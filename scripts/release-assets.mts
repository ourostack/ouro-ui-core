// The files a release offers as downloads of their own, beside the zip of all of dist/: release-assets.json maps each
// dist/ path to its download name. `pnpm tokens` checks that list against what it builds, so a pull request fails when a
// file is left out, and release.yml runs this file to copy each one to release-assets/, which it attests and uploads.

import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

/** What a release holds only in its zip: whole folders a kit takes together, and web's presets. */
export const ZIP_ONLY = ["dist/hx/components/", "dist/hx/fluid/cases/", "dist/hx/journeys/", "dist/standard/", "dist/web/plain/", "dist/web/presets.json", "dist/web/themes/"];

/** The downloads whose names aren't their file's own. Every other one keeps its file's name, so a kit's link to it stays good. */
const RENAMED: Record<string, string> = {
  "dist/hx/a2ui/catalog.json": "ouro-hx-a2ui-catalog.json",
  "dist/hx/fluid/program.schema.json": "ouro-fluid.schema.json",
};

export const zipOnly = (path: string): boolean => ZIP_ONLY.some((p) => (p.endsWith("/") ? path.startsWith(p) : path === p));

export const readReleaseAssets = (): Record<string, string> =>
  JSON.parse(readFileSync(new URL("../release-assets.json", import.meta.url), "utf8")) as Record<string, string>;

/** Where the list differs from the dist/ paths the build writes, or gives a download a name kits don't know it by. */
export function releaseAssetProblems(built: Iterable<string>, assets: Record<string, string>): string[] {
  const paths = new Set(built);
  const names = Object.values(assets);
  return [
    ...[...paths].filter((path) => !(path in assets) && !zipOnly(path)).map((path) => `${path} is built, but a release wouldn't offer it. Fix: add it to release-assets.json, or to ZIP_ONLY in scripts/release-assets.mts if the zip is enough.`),
    ...Object.keys(assets).filter((path) => !paths.has(path)).map((path) => `release-assets.json lists ${path}, which the build doesn't write. Fix: its path.`),
    ...Object.entries(assets).filter(([path, name]) => name !== (RENAMED[path] ?? basename(path))).map(([path, name]) => `release-assets.json names ${path} ${name}, not ${RENAMED[path] ?? basename(path)}. Fix: keep the name releases already publish, since kits download it by that. If the file moved in dist/ and isn't called that, change its path in RENAMED in scripts/release-assets.mts.`),
    ...names.filter((name, i) => names.indexOf(name) !== i).map((name) => `release-assets.json gives two files the name ${name}. Fix: name one of them in RENAMED in scripts/release-assets.mts.`),
  ];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync("release-assets", { recursive: true });
  for (const [source, name] of Object.entries(readReleaseAssets())) copyFileSync(source, join("release-assets", name));
}
