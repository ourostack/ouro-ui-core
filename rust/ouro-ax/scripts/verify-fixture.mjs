import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const crateDir = resolve(scriptDir, "..");
const repoDir = resolve(crateDir, "../..");
const fixture = resolve(crateDir, "target/debug/ax-core-fixture");
const sourcePath = resolve(crateDir, "src/bin/ax-core-fixture.rs");
const inventoryPath = resolve(crateDir, "tests/fixtures/ax-cli-inventory.json");

assert.ok(fixture.startsWith(resolve(crateDir, "target") + "/"), "fixture must be the crate's test binary");

const source = await readFile(sourcePath, "utf8");
const [binaryInfo, sourceInfo] = await Promise.all([stat(fixture), stat(sourcePath)]);
assert.ok(binaryInfo.mtimeMs >= sourceInfo.mtimeMs, "fixture binary must be built from the current source");
for (const unsafeApi of [
  /\bstd::net\b/,
  /\bTcpStream\b/,
  /\bUdpSocket\b/,
  /\bstd::process::Command\b/,
  /\bCommand::new\b/,
  /\bstd::fs\b/,
  /\bFile::create\b/,
  /\breqwest\b/,
  /\bureq\b/,
  /\bhyper::/,
  /\btokio::net\b/,
]) {
  assert.doesNotMatch(source, unsafeApi, `fixture source must not use ${unsafeApi}`);
}

function run(args) {
  const result = spawnSync(fixture, args, {
    cwd: repoDir,
    encoding: "utf8",
    timeout: 5000,
  });
  if (result.error) throw result.error;
  assert.equal(result.signal, null, `fixture was terminated for ${args.join(" ")}`);
  return result;
}

function jsonOutput(result) {
  assert.equal(result.stderr, "", "successful fixture probes must not write to stderr");
  return JSON.parse(result.stdout);
}

const help = jsonOutput(run(["help", "--json"]));
const inventory = JSON.parse(await readFile(inventoryPath, "utf8"));
assert.deepEqual(
  help.commands.map((command) => command.name),
  inventory.cli,
  "fixture registration must equal its inventory",
);

const status = run(["status", "--json"]);
assert.equal(status.status, 0);
assert.deepEqual(jsonOutput(status), { status: "ok" });

const dryRun = run([
  "send",
  "mock-conversation",
  "--why",
  "isolation guard",
  "--dry-run",
  "--json",
]);
assert.equal(dryRun.status, 0);
const outcome = jsonOutput(dryRun);
assert.equal(outcome.state, "planned");
assert.equal(outcome.ax, "outcome/1");

const rejectedTarget = run([
  "send",
  "not-a-fixture-target",
  "--why",
  "isolation guard",
  "--json",
]);
assert.equal(rejectedTarget.status, 2);
assert.equal(JSON.parse(rejectedTarget.stdout).error.code, "needs-why");
