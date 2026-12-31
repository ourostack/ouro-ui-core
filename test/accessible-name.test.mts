import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { loadCatalog } from "../src/a2ui.mts";
import { machineIdIn, nameFault, nameProblems, nameWords, type NameProblem } from "../src/accessible-name.mts";
import * as actions from "../src/actions.mts";
import * as chatChoice from "../src/chat-choice.mts";
import * as ideas from "../src/ideas.mts";
import * as composed from "../src/composed.mts";
import { mcpAppTreeResult } from "../src/mcp-app.mts";
import { nameRuleBlock, nameRuleCopies } from "../scripts/hx-names.mts";
import shopping from "./fixtures/actions/shopping.actions.mts";

// Ouro HX's accessible-name rule (standard/hx/accessible-names.md, the claim name.well-formed): a name is one line, holds
// a letter or a number, includes the words its control shows, and holds no machine id.

const root = new URL("../", import.meta.url);
const vector = JSON.parse(await readFile(new URL("standard/hx/accessible-names.cases.json", root), "utf8")) as { version: string; cases: { why: string; name: string; visible?: string; problems: NameProblem[] }[] };
const page = await readFile(new URL("standard/hx/accessible-names.md", root), "utf8");
const PROBLEMS: readonly NameProblem[] = ["empty", "not-one-line", "no-letter-or-number", "machine-id", "visible-words-missing"];

test("every case in standard/hx/accessible-names.cases.json gives its problems, the vector every kit's copy of the rule passes", () => {
  assert.ok(vector.cases.length >= 40);
  for (const c of vector.cases) assert.deepEqual(nameProblems(c.name, c.visible), c.problems, `${c.why} ${JSON.stringify(c.name)} beside ${JSON.stringify(c.visible)}`);
});

test("the cases are a vector a kit can port: a version, a reason for each, only the rule's problems, and every problem shown", () => {
  assert.match(vector.version, /^\d+\.\d+\.\d+$/);
  assert.deepEqual(Object.keys(vector), ["version", "cases"]);
  for (const c of vector.cases) {
    assert.deepEqual(Object.keys(c).filter((k) => !["why", "name", "visible", "problems"].includes(k)), [], c.why);
    assert.ok(c.why.trim().endsWith("."), `${JSON.stringify(c.name)}: say why in a sentence`);
    for (const p of c.problems) assert.ok(PROBLEMS.includes(p), `${c.why}: ${p}`);
  }
  for (const p of PROBLEMS) assert.ok(vector.cases.some((c) => c.problems.includes(p)), `no case shows ${p}`);
  assert.ok(vector.cases.some((c) => c.problems.length > 1), "a case with two problems shows their order");
});

test("a name that isn't text is empty, and an empty one has only that problem", () => {
  for (const v of [undefined, null, 3, {}, ["Save"]]) assert.deepEqual(nameProblems(v), ["empty"], JSON.stringify(v));
  assert.deepEqual(nameProblems(" \n\t ", "Save"), ["empty"]);
});

test("a name's words: W3C's label-in-name tokens, lowercase runs of cased letters and digits, each letter of a script without case alone", () => {
  assert.deepEqual(nameWords("Add to list"), ["add", "to", "list"]);
  assert.deepEqual(nameWords("Wi-Fi"), ["wi", "fi"]);
  assert.deepEqual(nameWords("Page 2 of 10"), ["page", "2", "of", "10"]);
  assert.deepEqual(nameWords("Don’t"), ["don", "t"]);
  assert.deepEqual(nameWords("ＳＡＶＥ"), ["save"], "NFKD first");
  assert.deepEqual(nameWords("Résumé"), ["resume"], "marks dropped");
  assert.deepEqual(nameWords("STRASSE Straße"), ["strasse", "strasse"], "ß is ss, as case folding reads it");
  assert.deepEqual(nameWords("ΟΔΟΣ Οδός"), ["οδοσ", "οδοσ"], "final ς is σ, whether lowercase made it or the text had it");
  assert.deepEqual(nameWords("KAPI Kapı İzmir"), ["kapi", "kapi", "izmir"], "dotless ı is i, and İ is i once its dot is dropped");
  assert.deepEqual(nameWords("Ouro™ №5"), ["ouro", "5"], "a symbol is a space before NFKD, so it never turns into letters");
  assert.deepEqual(nameWords("Save (a (draft) copy) now"), ["save", "now"], "round brackets and what they hold are left out, nested too");
  assert.deepEqual(nameWords("Inbox [12]"), ["inbox", "12"], "square brackets are only punctuation");
  assert.deepEqual(nameWords("保存文件"), ["保", "存", "文", "件"]);
  assert.deepEqual(nameWords("Fi设置"), ["fi", "设", "置"], "a script with case keeps its words beside one without");
  assert.deepEqual(nameWords("→ ×"), []);
});

test("the machine-id detector is web's Ouro check rule: a GUID, a hex id and a token are ids; words, dates, versions, colours, slugs and paths are not", () => {
  assert.deepEqual(machineIdIn("Tenant 3F2504E0-4F89-11D3-9A0C-0305E82C3301"), { kind: "a GUID", id: "3F2504E0-4F89-11D3-9A0C-0305E82C3301" });
  assert.deepEqual(machineIdIn("commit 0123456789abcdef0123456789abcdef01234567"), { kind: "a hex id", id: "0123456789abcdef0123456789abcdef01234567" });
  assert.deepEqual(machineIdIn("Built 9fceb02"), { kind: "a hex id", id: "9fceb02" });
  assert.deepEqual(machineIdIn("key aGVsbG8gd29ybGQhIEhlbGxvIQ=="), { kind: "a token", id: "aGVsbG8gd29ybGQhIEhlbGxvIQ==" });
  assert.equal(machineIdIn("session eyJhbGciOiJIUzI1NiJ9")?.kind, "a token");
  for (const fine of ["Lemon orzo", "2026-12-13", "Version 1.14.10", "#3b82f6", "shopping-list-2026-weekly", "src/components/RecipeCard12345abcXYZ", "deadbeef", "1234567", "Facade"]) assert.equal(machineIdIn(fine), null, fine);
});

test("nameFault says what is wrong and the fix, after the name's own field, and nothing for a good name", () => {
  assert.equal(nameFault("Save"), undefined);
  assert.equal(nameFault("Add to list", "Add"), undefined);
  assert.equal(nameFault(""), "is empty, so a screen reader says only what kind of thing it is. Fix: the words a person sees on it, or a few words saying what it does.");
  assert.match(nameFault("×\n")!, /^breaks the line or holds a tab or another control character\. Fix: one line of plain words\. It also holds no letter or number, .*Fix: words, such as "Close" for ×\.$/);
  assert.match(nameFault("Commit 9fceb02")!, /^holds a hex id, "9fceb02", which no person can read or say \(standard\/hx\/machine-ids\.md\)\. Fix:/);
  assert.match(nameFault("Address", "Add")!, /^leaves out "Add", the words it shows, so voice control can't find it by what a person sees\. Fix: include those words in their order, best at the start\.$/);
});

test("the action model, the composed tree, the choice card and the idea board carry the rule byte for byte, since none may import it (pnpm hx:names)", async () => {
  const copies = await nameRuleCopies();
  assert.deepEqual(copies.map((c) => c.file), ["src/actions.mts", "src/composed.mts", "src/chat-choice.mts", "src/ideas.mts"]);
  for (const c of copies) assert.ok(c.same, `${c.file} differs from src/accessible-name.mts. Fix: pnpm hx:names.`);
  for (const c of vector.cases) {
    assert.deepEqual(actions.nameProblems(c.name, c.visible), c.problems, `actions.mts: ${c.why}`);
    assert.deepEqual(composed.nameProblems(c.name, c.visible), c.problems, `composed.mts: ${c.why}`);
    assert.deepEqual(chatChoice.nameProblems(c.name, c.visible), c.problems, `chat-choice.mts: ${c.why}`);
    assert.deepEqual(ideas.nameProblems(c.name, c.visible), c.problems, `ideas.mts: ${c.why}`);
  }
});

test("the copier finds the rule's block by its begin and end lines, and a source without one has none", async () => {
  const source = await readFile(new URL("src/accessible-name.mts", root), "utf8");
  const block = nameRuleBlock(source)!;
  assert.match(block, /^\/\/ ---- Ouro HX's accessible-name rule \(standard\/hx\/accessible-names\.md\)\./);
  assert.match(block, /\/\/ ---- End of Ouro HX's accessible-name rule\.\n$/);
  assert.ok(block.includes("export function nameProblems("));
  assert.equal(nameRuleBlock("// no rule here\n"), undefined);
  assert.ok(!/^import\b/m.test(block), "the block imports nothing, so each copy still runs alone");
});

test("the rule's page names each problem, in the rule's order", () => {
  const at = PROBLEMS.map((p) => page.indexOf(`\`${p}\``));
  for (const [i, p] of PROBLEMS.entries()) assert.ok(at[i]! >= 0, `standard/hx/accessible-names.md doesn't name ${p}`);
  assert.deepEqual([...at].sort((a, b) => a - b), at);
});

// Where core checks it (standard/hx/accessible-names.md): every module that builds a control refuses a name that breaks
// the rule, with the path or field that holds it.

const { defineAction, field } = actions;
const base = {
  id: "pin_recipe",
  consent: "write" as const,
  label: "Pin",
  description: "Pin this recipe.",
  agent: "Pin a recipe to the top of the person's kitchen.",
  input: { recipe: field.string({ label: "Recipe", description: "The recipe's id.", arg: true }) },
  output: {},
};

test("defineAction refuses a label that isn't a well-formed name, so no door or control is generated from one", () => {
  assert.throws(() => defineAction({ ...base, label: "\u2192" }), /action "pin_recipe": label holds no letter or number.*Fix: words/);
  assert.throws(() => defineAction({ ...base, label: "Pin\trecipe" }), /label breaks the line or holds a tab.*Fix: one line/);
  assert.throws(() => defineAction({ ...base, label: "Pin 9fceb02" }), /label holds a hex id, "9fceb02", which no person can read or say.*Fix:/);
  assert.throws(() => defineAction({ ...base, label: "Open 3f2504e0-4f89-11d3-9a0c-0305e82c3301" }), /label holds a GUID/);
  assert.throws(() => defineAction({ ...base, input: { recipe: field.string({ label: "\u2605", description: "The recipe's id.", arg: true }) } }), /input "recipe": label holds no letter or number/);
  assert.throws(() => defineAction({ ...base, input: { tags: field.list({ label: "Tags", description: "Tags.", of: field.string({ label: "#", description: "A tag." }), protocolOnly: true }) } }), /label holds no letter or number/, "a field inside a list is named too");
  assert.doesNotThrow(() => defineAction({ ...base, label: "Pin to top \u2191" }), "a symbol beside words is fine");
  assert.doesNotThrow(() => defineAction({ ...base, label: "Pin version 2.1" }), "a version is not a machine id");
  for (const a of shopping.actions) assert.deepEqual([a.label, ...Object.values(a.input).map((f) => f.label)].filter((l) => nameFault(l)), [], a.id);
});

const readJson = async (path: string) => JSON.parse(await readFile(new URL(path, root), "utf8"));
const hx = loadCatalog(await readJson("standard/hx/a2ui/catalog.json"));
const recipeJson = await readJson("standard/hx/a2ui/conformance/recipe.catalog.json");
const node = (id: string, component: string, props: composed.Obj): composed.ComposedNode => ({ id, component, props, children: [] });
const card = (...children: composed.ComposedNode[]): composed.ComposedNode => ({ id: "root", component: "Card", props: {}, children });

test("validateTree reports each name a screen reader would speak badly, at its path, and passes the rest", () => {
  const problems = composed.validateTree(hx, card(
    node("name", "TextField", { label: "", value: "/name" }),
    node("done", "Checkbox", { label: "\u2713", value: "/done" }),
    node("unit", "Select", { label: "Unit", value: "/unit", options: ["Grams", "\u2014"] }),
    node("photo", "Image", { url: "https://example.com/orzo.jpg", description: "\u{1F4F7}" }),
    node("title", "Heading", { text: "Lemon orzo", "@label": "Recipe 9fceb02" }),
    node("new", "Badge", { text: "New", "@label": "Recently added" }),
    node("servings", "TextField", { label: "Servings", value: "/servings", "@label": "Servings\tfor tonight" }),
    // Not names, or well formed: a paragraph may break lines, and an @label may add words around the ones shown.
    node("notes", "Text", { text: "Serves 4\nPrep 10 min" }),
    node("hot", "Alert", { title: "Oven hot", "@label": "Careful: oven hot" }),
    node("next", "Text", { text: "Next \u203a", "@label": "Next \u203a page" }),
  ));
  assert.deepEqual(problems.map((p) => p.path), ["/children/0/props/label", "/children/1/props/label", "/children/2/props/options/1", "/children/3/props/description", "/children/4/props/@label", "/children/5/props/@label", "/children/6/props/@label"]);
  const say = Object.fromEntries(problems.map((p) => [p.path, p.message]));
  assert.match(say["/children/0/props/label"]!, /^label is empty, so a screen reader says only what kind of thing it is\. Fix:/);
  assert.match(say["/children/1/props/label"]!, /^label holds no letter or number/);
  assert.match(say["/children/2/props/options/1"]!, /^option 2 holds no letter or number/);
  assert.match(say["/children/3/props/description"]!, /^description holds no letter or number/);
  assert.match(say["/children/4/props/@label"]!, /^@label holds a hex id, "9fceb02".* It also leaves out "Lemon orzo", the words it shows/);
  assert.match(say["/children/5/props/@label"]!, /^@label leaves out "New", the words it shows, so voice control can't find it by what a person sees\. Fix:/);
  assert.match(say["/children/6/props/@label"]!, /^@label breaks the line/);
});

test("a button's label comes from the catalog, so a catalog's malformed label is refused when loaded, and by validateTree when built by hand", () => {
  const relabel = (label: string) => {
    const json = structuredClone(recipeJson);
    json.metadata.extensions[Object.keys(json.metadata.extensions)[0]!].actions.share_recipe.label = label;
    return json;
  };
  assert.throws(() => loadCatalog(relabel("\u2197")), /^Error: catalog .*: share_recipe's label holds no letter or number.*Fix:/);
  const fieldJson = structuredClone(recipeJson);
  fieldJson.metadata.extensions[Object.keys(fieldJson.metadata.extensions)[0]!].actions.share_recipe.input.with.label = "";
  assert.throws(() => loadCatalog(fieldJson), /share_recipe's input with's label is empty/);
  // A catalog object built by hand, as a port or an MCP App may, still can't draw the button.
  const recipe = loadCatalog(recipeJson);
  const handMade: composed.Catalog = { ...recipe, actions: { ...recipe.actions, share_recipe: { ...recipe.actions.share_recipe!, label: "\u2197" } } };
  const button = node("share", "ActionButton", composed.actionButtonProps(handMade, "share_recipe", { recipe: "r1", with: "sam@example.com" }));
  const problems = composed.validateTree(handMade, card(button));
  assert.deepEqual(problems.map((p) => p.path), ["/children/0/props/label"]);
  assert.throws(() => mcpAppTreeResult({ text: "Share it.", catalog: handMade, tree: card(button) }), /\/children\/0\/props\/label label holds no letter or number/);
});
