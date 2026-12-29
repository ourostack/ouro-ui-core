import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { SHIPPED, newerThan, nextRelease, withVersion } from "../scripts/next-release.mts";

const root = new URL("../", import.meta.url);
const read = (path: string) => readFile(new URL(path, root), "utf8");

test("a merge that changes what core ships is released as the next patch, and one that doesn't is not (#248)", () => {
  assert.deepEqual(nextRelease("v1.17.0", "1.17.0", ["standard/hx/opens-when-asked.md"]), {
    action: "bump",
    version: "1.17.1",
    because: "changed since v1.17.0: standard/hx/opens-when-asked.md",
  });
  assert.equal(nextRelease("v1.17.0", "1.17.0", []).action, "none");
});

test("a version a pull request chose is the one released", () => {
  const chosen = nextRelease("v1.17.9", "1.18.0", ["src/actions.mts"]);
  assert.deepEqual([chosen.action, chosen.version], ["tag", "1.18.0"]);
  assert.ok(newerThan("v1.10.0", "v1.9.9"));
  assert.ok(!newerThan("1.17.0", "v1.17.0"));
  assert.ok(!newerThan("0.21.0", "v1.0.0"));
  assert.throws(() => newerThan("main", "v1.0.0"), /not a version/);
});

test("a bump finds the version in every file that holds it", async () => {
  for (const file of ["package.json", "src/actions.mts", "rust/ouro-ax/README.md"]) {
    const text = await read(file);
    const bumped = withVersion(file, text, "98.7.6");
    assert.notEqual(bumped, text);
    assert.match(bumped, /98\.7\.6/);
  }
  assert.throws(() => withVersion("package.json", "{}", "1.0.0"), /HOLDS_VERSION/);
});

test("everything the build reads counts as shipped", async () => {
  const build = await read("scripts/build.mts");
  const inputs = [...build.matchAll(/(?:new URL\(|vendored\()[`"]((?:src|standard|templates|tokens|scripts)\/[^`"$]*)/g)].map((m) => m[1]!);
  assert.ok(inputs.length > 10);
  assert.deepEqual(inputs.filter((path) => !SHIPPED.some((shipped) => path === shipped || path.startsWith(`${shipped}/`))), []);
});

test("a change to the standalone release assets counts as shipped", () => {
  assert.ok(SHIPPED.includes("release-assets.json"));
  assert.equal(nextRelease("v1.17.0", "1.17.0", ["release-assets.json"]).action, "bump");
});

test("a tag whose release failed is run again, or passed over once main has moved, since the tag never picks up a fix", () => {
  assert.equal(nextRelease("v1.17.1", "1.17.1", [], { moved: false }).action, "again");
  const past = nextRelease("v1.17.1", "1.17.1", [], { moved: true });
  assert.deepEqual([past.action, past.version], ["bump", "1.17.2"]);
});

test("Release can be started on a tag, and Release auto starts it, since a tag pushed by a workflow starts nothing", async () => {
  assert.match(await read(".github/workflows/release.yml"), /^  workflow_dispatch:$/m);
  const auto = await read(".github/workflows/release-auto.yml");
  assert.match(auto, /workflows: \[CI\]/);
  assert.match(auto, /gh workflow run release\.yml --ref "\$TAG"/);
  // The rules count only the pull request's own CI run, which GitHub holds for approval (#251).
  assert.match(auto, /--event pull_request --commit "\$head"/);
  assert.match(auto, /actions\/runs\/\$run\/approve/);
  // Without a message of its own the squash credits the bot, which main's rules refuse.
  assert.match(auto, /gh pr merge .*--subject .*--body-file /);
});

test("a release refreshes the release set before it commits, and a kit that can't be read doesn't stop it", async () => {
  const auto = await read(".github/workflows/release-auto.yml");
  assert.match(auto, /next-release\.mts bump "\$VERSION"\n(?: +#.*\n)* +timeout \d+ node scripts\/release-sets\.mts > \/dev\/null \|\| echo "::warning::[^\n]*\n[\s\S]*?git commit -qam "Release v\$VERSION"/);
});

test("a second try finishes the release whose version the first one merged, and leaves anyone else's commit alone (ourostack/.github#1009)", async () => {
  const auto = await read(".github/workflows/release-auto.yml");
  const guard = auto.match(/name: Decide the next release\n +run: \|\n([\s\S]*?exit 0\n +fi\n)/)?.[1];
  assert.ok(guard);
  /** Where the step goes on from, when main got these commits after the one CI passed on; undefined when it stops there. */
  const goesOnFrom = async (...since: string[]) => {
    const cwd = await mkdtemp(join(tmpdir(), "release-auto-"));
    try {
      const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
      git("init", "-q");
      for (const subject of ["Before", "A change (#8)"]) git("commit", "-q", "--allow-empty", "-m", subject);
      const passed = git("rev-parse", "HEAD");
      for (const subject of since) {
        const [, by, title] = subject.match(/^(?:(.+?): )?(.*)$/)!;
        git("commit", "-q", "--allow-empty", "-m", title!, "--author", `${by ?? "t"} <t@example.com>`);
      }
      git("update-ref", "refs/remotes/origin/main", "HEAD");
      git("switch", "-q", "--detach", passed);
      const said = execFileSync("bash", ["-eo", "pipefail", "-c", `${guard}\necho goes-on`], { cwd, encoding: "utf8", env: { ...process.env, GITHUB_STEP_SUMMARY: join(cwd, "summary") } });
      return said.includes("goes-on") ? git("log", "-1", "--format=%s") : undefined;
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  };
  assert.equal(await goesOnFrom(), "A change (#8)");
  assert.equal(await goesOnFrom("github-actions[bot]: Release v1.17.25 (#9)"), "Release v1.17.25 (#9)");
  assert.equal(await goesOnFrom("Release v1.18.0 (#9)"), undefined, "a person's, which waits for its own CI");
  assert.equal(await goesOnFrom("Another change (#9)"), undefined);
  assert.equal(await goesOnFrom("github-actions[bot]: Release v1.17.25 (#9)", "Another change (#10)"), undefined);
  assert.equal(await goesOnFrom("Another change (#9)", "github-actions[bot]: Release v1.17.25 (#10)"), undefined);
});

test("a release that didn't go out is told from a job of its own, so a lost runner is told too", async () => {
  const auto = await read(".github/workflows/release-auto.yml");
  assert.match(auto, /\n  report:\n[\s\S]*?needs: release\n    if: always\(\) && needs\.release\.result != 'skipped'\n/);
  assert.match(auto, /OUTCOME: \$\{\{ needs\.release\.result \}\}/);
});
