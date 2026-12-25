import { spawnSync } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fetchAgain } from "../../../scripts/fetch-again.mts";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const crateDir = resolve(scriptDir, "..");
const repoDir = resolve(crateDir, "../..");
const parity = JSON.parse(await readFile(resolve(crateDir, "parity.json"), "utf8"));
const revision = parity.upstream.revision;
const files = [
  "xray.ts",
  "xray.kit.mts",
  "ax-claims.ts",
  "checks.ts",
  "component.ts",
  "dev-commands.ts",
  "precise-copy.ts",
  "outcome.ts",
  "terminal.ts",
  "wait.ts",
  "work-event.ts",
  "cli.ts",
  "ax-command.ts",
  "exit-codes.ts",
  "problem.ts",
  "effects.ts",
  "voice.ts",
  "doctor.ts",
  "help.ts",
  "output.ts",
  "mcp.ts",
];
const scratch = resolve(crateDir, "target/upstream-xray");
const fixture = resolve(crateDir, "target/debug/ax-core-fixture");
const mcpFixture = resolve(crateDir, "target/debug/ax-mcp-fixture");
const inventory = resolve(crateDir, "tests/fixtures/ax-cli-inventory.json");
const relevantClaims = [...parity.cli, ...parity.mcp].map(({ claim }) => claim);

try {
  await mkdir(scratch, { recursive: true });
  const sources = await Promise.all(
    files.map(async (file) => {
      const url = `https://raw.githubusercontent.com/ourostack/ouro-ui/${revision}/registry/ouro/ax/${file}`;
      const response = await fetchAgain(url, (from) => fetch(from, { signal: AbortSignal.timeout(10_000) }));
      if (!response.ok) {
        throw new Error(`Could not fetch pinned upstream file ${file}: HTTP ${response.status}`);
      }
      return [file, await response.text()];
    }),
  );
  for (const [file, source] of sources) {
    await writeFile(resolve(scratch, file), source);
  }
  await writeFile(
    resolve(scratch, "package.json"),
    JSON.stringify({ type: "module", imports: { "#ouro-ax/*": "./*" } }),
  );

  const run = spawnSync(
    process.execPath,
    [
      resolve(scratch, "xray.ts"),
      "--cli",
      fixture,
      "--mcp",
      mcpFixture,
      "--inventory",
      inventory,
      "--home",
      resolve(crateDir, "target/xray-home"),
      "--guard",
      "node rust/ouro-ax/scripts/verify-fixture.mjs",
      "--env",
      "MOCK_URL=http://127.0.0.1:5999",
      "--state",
      "status --json",
      "--events",
      "events --json",
      "--sample",
      "conversation=mock-conversation",
      "--conformance",
      "--json",
      "--timeout",
      "5000",
    ],
    { cwd: repoDir, encoding: "utf8", maxBuffer: 8 * 1024 * 1024, timeout: 120_000 },
  );
  if (run.error) throw run.error;
  if (run.status !== 0) {
    process.stderr.write(run.stderr);
    process.stdout.write(run.stdout);
    throw new Error(`Pinned upstream X-ray exited ${run.status ?? "without a status"}`);
  }

  const report = JSON.parse(run.stdout);
  if (report.conformant !== true) throw new Error("Pinned upstream X-ray did not report conformance");
  const failedChecks = report.results.filter((result) => result.verdict === "fail");
  const skippedChecks = report.results.filter((result) => result.verdict === "skip");
  if (failedChecks.length > 0) {
    throw new Error(
      `Pinned upstream X-ray reported failed checks: ${failedChecks.map((result) => result.claim).join(", ")}`,
    );
  }
  const failedMust = report.claims.filter(
    (claim) => claim.tier === "must" && (claim.fail > 0 || claim.skip > 0),
  );
  if (failedMust.length > 0) {
    throw new Error(`Pinned upstream X-ray has unproven must claims: ${failedMust.map((claim) => claim.id).join(", ")}`);
  }
  const byId = new Map(report.claims.map((claim) => [claim.id, claim]));
  for (const id of relevantClaims) {
    const claim = byId.get(id);
    if (!claim || claim.fail !== 0 || claim.skip !== 0 || claim.pass === 0) {
      throw new Error(`Pinned upstream X-ray did not fully check ${id}`);
    }
  }
  const skippedClaims = report.claims.filter((claim) => claim.skip > 0).map((claim) => claim.id);
  const skippedNotes = report.claims.flatMap((claim) =>
    claim.skipped.map((check) => `${claim.id}: ${check.note}`),
  );
  process.stdout.write(
    `Pinned upstream X-ray ${revision}: conformant; ${report.results.length} checks, ` +
      `${report.results.length - failedChecks.length - skippedChecks.length} passed, ` +
      `${failedChecks.length} failed, ${skippedChecks.length} non-must check(s) skipped` +
      `${skippedClaims.length ? ` (${skippedNotes.join("; ")})` : ""}; ` +
      `${relevantClaims.length} AX parity claims passed.\n`,
  );
} finally {
  await rm(scratch, { recursive: true, force: true });
}
