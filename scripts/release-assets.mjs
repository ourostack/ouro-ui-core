import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const assets = JSON.parse(readFileSync("release-assets.json", "utf8"));
mkdirSync("release-assets", { recursive: true });
for (const [source, name] of Object.entries(assets)) {
  copyFileSync(source, join("release-assets", name));
}
