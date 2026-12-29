import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
