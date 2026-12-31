// pnpm hx:names: copies Ouro HX's accessible-name rule from src/accessible-name.mts into src/actions.mts,
// src/composed.mts, src/chat-choice.mts and src/ideas.mts, byte for byte, between the rule's begin and end lines. None
// of them may import it: the action model imports only node: modules, and the others import nothing, so apps can vendor
// each file alone.
// test/accessible-name.test.mts fails when a copy differs. `--check` only reports.
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const NAME_RULE_COPIES = Object.freeze(["src/actions.mts", "src/composed.mts", "src/chat-choice.mts", "src/ideas.mts"]);
const BEGIN = "// ---- Ouro HX's accessible-name rule (standard/hx/accessible-names.md).";
const END = "// ---- End of Ouro HX's accessible-name rule.\n";

/** The rule's block in some source: from its begin line to its end line, inclusive; undefined when it has none. */
export function nameRuleBlock(text: string): string | undefined {
  const start = text.indexOf(BEGIN);
  const end = text.indexOf(END, start);
  return start < 0 || end < 0 ? undefined : text.slice(start, end + END.length);
}

const root = new URL("../", import.meta.url);

/** Each copy's file and whether it already equals the source; throws when the source or a copy has no block. */
export async function nameRuleCopies(): Promise<{ file: string; text: string; same: boolean; next: string }[]> {
  const block = nameRuleBlock(await readFile(new URL("src/accessible-name.mts", root), "utf8"));
  if (!block) throw new Error("src/accessible-name.mts has no rule block. Fix: put the rule between its begin and end lines.");
  return Promise.all(
    NAME_RULE_COPIES.map(async (file) => {
      const text = await readFile(new URL(file, root), "utf8");
      const copy = nameRuleBlock(text);
      if (!copy) throw new Error(`${file} has no copy of the accessible-name rule. Fix: paste the block from src/accessible-name.mts, begin and end lines included, then run pnpm hx:names.`);
      return { file, text, same: copy === block, next: text.replace(copy, () => block) };
    }),
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes("--check");
  const stale = (await nameRuleCopies()).filter((c) => !c.same);
  if (check) {
    if (stale.length) throw new Error(`${stale.map((c) => c.file).join(", ")} ${stale.length === 1 ? "differs" : "differ"} from src/accessible-name.mts. Fix: pnpm hx:names.`);
    console.log("the accessible-name rule's copies match");
  } else {
    for (const c of stale) await writeFile(new URL(c.file, root), c.next);
    console.log(stale.length ? `copied the accessible-name rule into ${stale.map((c) => c.file).join(", ")}` : "the accessible-name rule's copies already match");
  }
}
