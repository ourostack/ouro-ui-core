import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { readReleaseAssets, releaseAssetProblems, zipOnly } from "../scripts/release-assets.mts";

const workflow = readFileSync(new URL("../.github/workflows/release.yml", import.meta.url), "utf8");
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const assets = readReleaseAssets();
const built = [...Object.keys(assets), "dist/hx/components/button.spec.json", "dist/standard/hx/turn.md", "dist/web/presets.json"];
const script = fileURLToPath(new URL("../scripts/release-assets.mts", import.meta.url));

/** The files the README names anywhere, in its tables or its lists, that a release has only in its zip by mistake. */
function missingReadmeFiles(text: string, files: Record<string, string>): string[] {
  const paths = [...text.matchAll(/\bdist\/[\w./-]+\.(?:mts|json|js|css|swift|kt|cs|xaml|html)\b/g)].map((match) => match[0]);
  assert.ok(paths.length > 0, "README names individual dist files");
  return [...new Set(paths.filter((path) => !(path in files) && !zipOnly(path)))];
}

const attestsWhatItUploads = (text: string): boolean =>
  /uses: actions\/attest-build-provenance@[0-9a-f]{40} # v\S+\n\s+with:\n\s+subject-path: release-assets\/\*\n/.test(text) &&
  /gh release create [^\n]*\n\s+release-assets\/\*\n/.test(text);

test("every dist file the README names is a release asset", () => {
  assert.deepEqual(missingReadmeFiles(readme, assets), []);
  for (const path of ["dist/hx/ouro-turn.mts", "dist/hx/turn.cases.json", "dist/hx/reader-place.cases.json", "dist/actions/ouro-actions-android.mts"]) {
    const { [path]: _, ...without } = assets;
    assert.deepEqual(missingReadmeFiles(readme, without), [path]);
  }
  assert.deepEqual(missingReadmeFiles(`${readme}\n| A kit | \`dist/hx/ouro-new.mts\` |\n`, assets), ["dist/hx/ouro-new.mts"]);
});

test("the build refuses a release that leaves out, misplaces or renames any download", () => {
  assert.deepEqual(releaseAssetProblems(built, assets), []);
  for (const path of Object.keys(assets)) {
    const { [path]: _, ...without } = assets;
    assert.equal(releaseAssetProblems(built, without).length, 1, `${path} can be left out`);
    assert.equal(releaseAssetProblems(built.filter((p) => p !== path), assets).length, 1, `${path} can go unbuilt`);
    assert.equal(releaseAssetProblems(built, { ...assets, [path]: `new-${assets[path]}` }).length, 1, `${path} can be renamed`);
  }
  assert.equal(releaseAssetProblems([...built, "dist/hx/ouro-new.mts"], assets).length, 1);
  const { "dist/hx/a2ui/catalog.json": name, ...others } = assets;
  const moved = releaseAssetProblems([...built.filter((p) => p !== "dist/hx/a2ui/catalog.json"), "dist/a2ui/catalog.json"], { ...others, "dist/a2ui/catalog.json": name! });
  assert.match(moved.join(), /keep the name releases already publish.*change its path in RENAMED/);
  assert.match(readFileSync(new URL("../scripts/build.mts", import.meta.url), "utf8"), /releaseAssetProblems\(\[\.\.\.files\.keys\(\)\]/);
});

test("the release stages, attests and uploads the same files, including the zip", () => {
  assert.match(workflow, /reader-place\.cases\.json.*standard\/hx\/reader-place\.md/);
  assert.match(workflow, /rm -rf release-assets\n\s+mkdir release-assets\n\s+\(cd dist && zip -qr "\.\.\/release-assets\/ouro-ui-core-\$GITHUB_REF_NAME-dist\.zip" \.\)\n\s+node scripts\/release-assets\.mts\n/);
  assert.ok(attestsWhatItUploads(workflow));
  for (const narrower of ["release-assets/*.mts", "release-assets/*.json"]) {
    assert.ok(!attestsWhatItUploads(workflow.replace("subject-path: release-assets/*", `subject-path: ${narrower}`)), narrower);
  }
  assert.ok(workflow.indexOf("attest-build-provenance") < workflow.indexOf("gh release create"));
  assert.match(workflow, /^permissions:\n(?: {2}.*\n)*? {2}id-token: write\n/m);
  assert.match(workflow, /^permissions:\n(?: {2}.*\n)*? {2}attestations: write\n/m);
});

test("staging copies each file under its download name, and fails for a missing one", () => {
  const root = mkdtempSync(join(tmpdir(), "ouro-release-"));
  try {
    for (const source of Object.keys(assets)) {
      mkdirSync(dirname(join(root, source)), { recursive: true });
      writeFileSync(join(root, source), source);
    }
    execFileSync(process.execPath, [script], { cwd: root });
    assert.deepEqual(readdirSync(join(root, "release-assets")).sort(), Object.values(assets).sort());
    for (const [source, name] of Object.entries(assets)) {
      assert.equal(readFileSync(join(root, "release-assets", name), "utf8"), source);
    }
    rmSync(join(root, "dist/hx/ouro-turn.mts"));
    assert.notEqual(spawnSync(process.execPath, [script], { cwd: root }).status, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
