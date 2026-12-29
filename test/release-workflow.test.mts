import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const workflow = readFileSync(new URL("../.github/workflows/release.yml", import.meta.url), "utf8");
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const assets = JSON.parse(readFileSync(new URL("../release-assets.json", import.meta.url), "utf8")) as Record<string, string>;
const script = fileURLToPath(new URL("../scripts/release-assets.mjs", import.meta.url));

function missingReadmeFiles(text: string, files: Record<string, string>): string[] {
  const section = text.split("`pnpm tokens` writes:\n")[1]?.split("\n## ")[0];
  assert.ok(section, "README lists the files pnpm tokens writes");
  const paths = [...section.matchAll(/`(dist\/[a-zA-Z0-9._/-]+\.(?:mts|json|js|css|swift|kt|cs|xaml|html))`/g)]
    .map((match) => match[1]!);
  assert.ok(paths.length > 0, "README lists individual dist files");
  return [...new Set(paths.filter((path) => !(path in files)))];
}

test("every individual dist file in the README is a release asset", () => {
  assert.deepEqual(missingReadmeFiles(readme, assets), []);
  const names = Object.values(assets);
  assert.equal(new Set(names).size, names.length, "release asset names must be unique");
  assert.ok(Object.keys(assets).every((path) => /^dist\/[\w./-]+$/.test(path) && !path.split("/").includes("..")));
  assert.ok(names.every((name) => /^[\w.-]+$/.test(name) && name !== "." && name !== ".."));
});

test("the README check catches either missing Turn file and a newly documented rule", () => {
  for (const path of ["dist/hx/ouro-turn.mts", "dist/hx/turn.cases.json"]) {
    const without = { ...assets };
    delete without[path];
    assert.deepEqual(missingReadmeFiles(readme, without), [path]);
  }
  assert.deepEqual(missingReadmeFiles(readme.replace("\n## What the components promise", "\n- `dist/hx/ouro-new.mts`\n\n## What the components promise"), assets), ["dist/hx/ouro-new.mts"]);
});

test("the release stages, attests and uploads the same files, including the zip", () => {
  assert.match(workflow, /rm -rf release-assets\n\s+mkdir release-assets\n\s+\(cd dist && zip -qr "\.\.\/release-assets\/ouro-ui-core-\$GITHUB_REF_NAME-dist\.zip" \.\)\n\s+node scripts\/release-assets\.mjs/);
  assert.match(workflow, /uses: actions\/attest-build-provenance@[0-9a-f]{40} # v\S+\n\s+with:\n\s+subject-path: release-assets\/\*/);
  assert.match(workflow, /gh release create [^\n]*\n\s+release-assets\/\*\n/);
  assert.ok(workflow.indexOf("attest-build-provenance") < workflow.indexOf("gh release create"));
  assert.match(workflow, /^permissions:\n(?: {2}.*\n)*? {2}id-token: write\n/m);
  assert.match(workflow, /^permissions:\n(?: {2}.*\n)*? {2}attestations: write\n/m);
});

test("the staging script copies each manifest entry under its release name and fails for a missing source", () => {
  const root = mkdtempSync(join(tmpdir(), "ouro-release-"));
  try {
    copyFileSync(new URL("../release-assets.json", import.meta.url), join(root, "release-assets.json"));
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
