// Decides core's next release, and writes a version where core names its own. .github/workflows/release-auto.yml runs it
// after CI passes on main, so a merge that changes what core ships is released without anyone remembering to (#248).
//
//   node scripts/next-release.mts decide <tag>  prints { newest, action, version, because } for the checked-out commit; <tag>
//                                               is the newest release tag when GitHub has its release, and empty when not
//   node scripts/next-release.mts bump 1.18.0   writes the version, then regenerates every file stamped with it
//
// A pull request that needs more than a patch runs `bump` itself: the version it merges is the one released.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** What an adopter gets from a release: its asset list, the inputs of dist/, and the Rust crate, which is taken by tag. */
export const SHIPPED = ["package.json", "release-assets.json", "rust/ouro-ax", "scripts/build.mts", "scripts/fluid-conformance.mts", "scripts/release-assets.mts", "src", "standard", "templates/web", "tokens"];

/** The files that hold the version themselves; the generators stamp the rest. */
const HOLDS_VERSION: Record<string, RegExp> = {
  "package.json": /(?<="version": ")\d+\.\d+\.\d+(?=")/,
  "src/actions.mts": /(?<=ACTIONS_VERSION = ")\d+\.\d+\.\d+(?=")/,
  "rust/ouro-ax/README.md": /(?<=tag = "v)\d+\.\d+\.\d+(?=")/,
};
const GENERATORS = ["actions:generate", "actions:windows:generate", "actions:android:generate", "actions:tools:generate", "a2ui:generate"];

const parts = (version: string): [number, number, number] => {
  const match = version.match(/^v?(\d+)\.(\d+)\.(\d+)$/);
  if (!match) throw new Error(`"${version}" is not a version such as 1.18.0.`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
};

export function newerThan(a: string, b: string): boolean {
  const [x, y] = [parts(a), parts(b)];
  const at = x.findIndex((n, i) => n !== y[i]);
  return at >= 0 && x[at]! > y[at]!;
}

export interface Decision {
  /**
   * `tag`: main already holds the version, so tag it. `bump`: main needs the next patch first. `again`: the newest tag's release
   * failed and main hasn't moved, so run Release on it again. `none`: nothing to release.
   */
  action: "tag" | "bump" | "again" | "none";
  version: string;
  because: string;
}

/**
 * The next release, from the newest release tag, package.json's version and the shipped files that differ between them.
 * `stuck` is a newest tag GitHub has no release for: `moved` says whether main has a commit after it, whose fix the tag lacks.
 */
export function nextRelease(newest: string, version: string, changed: readonly string[], stuck?: { moved: boolean }): Decision {
  if (newerThan(version, newest)) return { action: "tag", version, because: `package.json says ${version}, which is newer than ${newest}` };
  const [major, minor, patch] = parts(newest);
  const next = `${major}.${minor}.${patch + 1}`;
  if (stuck) return stuck.moved ? { action: "bump", version: next, because: `${newest} was never released, and main has moved on` } : { action: "again", version, because: `${newest} was never released` };
  if (!changed.length) return { action: "none", version, because: `nothing core ships has changed since ${newest}` };
  return { action: "bump", version: next, because: `changed since ${newest}: ${changed.join(", ")}` };
}

/** One file's text with the version in it replaced; a file that no longer names one fails. */
export function withVersion(file: string, text: string, version: string): string {
  parts(version);
  const pattern = HOLDS_VERSION[file];
  if (!pattern?.test(text)) throw new Error(`${file} doesn't name core's version where scripts/next-release.mts looks. Fix: HOLDS_VERSION.`);
  return text.replace(pattern, version);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
  const [command, version] = process.argv.slice(2);
  if (command === "decide") {
    const newest = git("tag", "--list", "v*.*.*").filter((tag) => /^v\d+\.\d+\.\d+$/.test(tag)).reduce((a, b) => (newerThan(b, a) ? b : a), "v0.0.0");
    if (newest === "v0.0.0") throw new Error("This clone has no release tag. Fix: git fetch --tags.");
    const pkg = JSON.parse(readFileSync(`${root}package.json`, "utf8")) as { version: string };
    const stuck = version === newest ? undefined : { moved: git("rev-list", `${newest}..HEAD`).length > 0 };
    console.log(JSON.stringify({ newest, ...nextRelease(newest, pkg.version, git("diff", "--name-only", newest, "HEAD", "--", ...SHIPPED), stuck) }));
  } else if (command === "bump" && version) {
    for (const file of Object.keys(HOLDS_VERSION)) writeFileSync(`${root}${file}`, withVersion(file, readFileSync(`${root}${file}`, "utf8"), version));
    for (const script of GENERATORS) execFileSync("pnpm", ["--silent", script], { cwd: root, stdio: "inherit" });
  } else {
    console.error("Usage: node scripts/next-release.mts decide <the newest tag, if released> | bump <version>");
    process.exitCode = 2;
  }
}
