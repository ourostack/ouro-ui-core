// Which Ouro UI kits have each component a spec names. A spec's `platforms.<kit>.type` names the kit's component and ends
// " (not yet built)" when the kit doesn't have it. An agent choosing a component reads that, so it is written from what
// each native kit's main declares, never by hand (#268). Web's own entry is not judged.
//
//   node scripts/spec-kits.mts           read the kits and correct the specs
//   node scripts/spec-kits.mts --check   fail when a spec is wrong; main's scheduled CI runs it
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** How each native kit declares a component, and how a spec that doesn't name it yet would. */
export const KITS: Record<string, { repository: string; path: string; declares: string; type: (name: string) => string }> = {
  apple: {
    repository: "ourostack/ouro-ui-apple",
    path: "Sources/OuroHX",
    // A view, or a modifier such as .ouroSheet(...).
    declares: "^(@[A-Za-z()]+ )*public (struct|final class|enum|typealias) Ouro[A-Za-z0-9]+|^ +public func ouro[A-Za-z0-9]+",
    type: (name) => name,
  },
  windows: {
    repository: "ourostack/ouro-ui-windows",
    path: "src/Ouro.UI.Windows",
    declares: "^ *public [a-z ]*class Ouro[A-Za-z0-9]+",
    type: (name) => `Ouro.UI.Windows.${name}`,
  },
  android: {
    repository: "ourostack/ouro-ui-android",
    path: "ouro-hx/src/main",
    declares: "^fun (<[^>]*> )?([A-Za-z]+\\.)?Ouro[A-Za-z0-9]+",
    type: (name) => `bot.ouro.ui.hx.${name}, in Jetpack Compose (ourostack/ouro-ui-android)`,
  },
};

export interface Spec {
  name: string;
  platforms: Record<string, { type: string }>;
}

const NOTE = " (not yet built)";
/** The note, or the older "; not yet built", however often it was added. */
const NOTES = /(?: \(not yet built\)|; not yet built)+$/;
/** The component's name on native kits: swipe-actions is OuroSwipeActions. */
const nativeName = (spec: string): string => `Ouro${spec.split("-").map((word) => word[0]!.toUpperCase() + word.slice(1)).join("")}`;
/** The component a type names: "Ouro.UI.Windows.OuroCard, a templated ..." is OuroCard, ".ouroSheet(...)" is ouroSheet. */
const named = (type: string): string | undefined => /\b(?:Ouro|ouro)[A-Z][A-Za-z0-9]*/.exec(type)?.[0];

/** The spec's platforms as the kits are: `has` gives the names each kit declares. A kit it leaves out is not judged. */
export function platformsNow(spec: Spec, has: Record<string, ReadonlySet<string>>): Spec["platforms"] {
  const now = structuredClone(spec.platforms);
  for (const [kit, names] of Object.entries(has)) {
    const entry = now[kit];
    if (!entry) {
      if (names.has(nativeName(spec.name))) now[kit] = { type: KITS[kit]!.type(nativeName(spec.name)) };
      continue;
    }
    const bare = entry.type.replace(NOTES, "");
    // A kit may have it as a modifier instead: Apple's OuroSheet is .ouroSheet(...).
    const modifier = nativeName(spec.name).replace("Ouro", "ouro");
    if (names.has(named(bare) ?? nativeName(spec.name))) entry.type = bare;
    else if (names.has(modifier)) entry.type = `.${modifier}(...) (${KITS[kit]!.repository.split("/")[1]})`;
    else entry.type = bare + NOTE;
  }
  return now;
}

/** The names a kit's main declares. */
function declared(kit: (typeof KITS)[string]): Set<string> {
  const into = mkdtempSync(join(tmpdir(), "spec-kits-"));
  try {
    execFileSync("git", ["clone", "--quiet", "--depth=1", "--no-checkout", `https://github.com/${kit.repository}.git`, into]);
    // git grep fails when nothing matches, so a kit that moved its components is an error, not a kit with none.
    const lines = execFileSync("git", ["-C", into, "grep", "-hoE", kit.declares, "HEAD", "--", kit.path], { encoding: "utf8" });
    return new Set(lines.trim().split("\n").map((line) => /[Oo]uro[A-Za-z0-9]+$/.exec(line)![0]));
  } finally {
    rmSync(into, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes("--check");
  const has = Object.fromEntries(Object.entries(KITS).map(([name, kit]) => [name, declared(kit)]));
  const dir = new URL("../standard/hx/components/", import.meta.url);
  let wrong = 0;
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".spec.json"))) {
    const text = readFileSync(new URL(file, dir), "utf8");
    const spec = JSON.parse(text) as Spec;
    const platforms = platformsNow(spec, has);
    for (const [kit, { type }] of Object.entries(platforms)) {
      if (type === spec.platforms[kit]?.type) continue;
      wrong++;
      console.log(`${spec.name}, ${kit}: ${JSON.stringify(spec.platforms[kit]?.type ?? null)} ${check ? "should be" : "is now"} ${JSON.stringify(type)}`);
    }
    if (!check) writeFileSync(new URL(file, dir), `${JSON.stringify({ ...spec, platforms }, null, 2)}\n`);
  }
  if (check && wrong > 0) {
    console.error(`${wrong} notes differ from what the kits' main has. Fix: node scripts/spec-kits.mts, and commit it.`);
    process.exitCode = 1;
  } else console.log(check ? "Every spec says which kits have its component." : `${wrong} notes corrected.`);
}
