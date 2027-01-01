import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { HX_COMPONENTS } from "../src/hx-claims.mts";
import { SAME_TREE_SETTINGS, SAME_TREE_THEMES, caseReadings, sameTreeProblems, treeDifferences, type SameTreeCase, type TreeField, type TreeNode } from "../src/same-tree.mts";
import { THEMES } from "../src/tokens.mts";
import { renderWeb } from "../src/web.mts";

// Ouro HX's theme rule (standard/hx/same-tree.md, the claim theme.same-tree): in every theme, in light and dark, and
// with increased contrast, each spec case reads the same accessibility tree.

const root = new URL("../", import.meta.url);
const vector = JSON.parse(await readFile(new URL("standard/hx/same-tree.cases.json", root), "utf8")) as { version: string; settings: string[]; cases: SameTreeCase[] };
const page = await readFile(new URL("standard/hx/same-tree.md", root), "utf8");
const FIELDS: readonly TreeField[] = ["reading", "node", "role", "name", "states", "actions", "focus"];

test("every case in standard/hx/same-tree.cases.json gives its differences, the vector every kit's copy of the comparison passes", () => {
  assert.ok(vector.cases.length >= 20);
  for (const c of vector.cases) assert.deepEqual(treeDifferences(caseReadings(c)), c.differences, c.why);
});

test("a case's readings are its tree under every setting, but for the missing and changed ones, and then any other setting it changes", () => {
  const tree: TreeNode[] = [{ role: "button", name: "Send", actions: ["press"], focus: 1 }];
  const renamed: TreeNode[] = [{ role: "button", name: "Post", actions: ["press"], focus: 1 }];
  const readings = caseReadings({ why: "", tree, changes: { "chart-dark": renamed, "coral-light-contrast": renamed }, missing: ["abyss-light"], differences: [] });
  assert.deepEqual(Object.keys(readings), [...SAME_TREE_SETTINGS.filter((s) => s !== "abyss-light"), "coral-light-contrast"]);
  assert.equal(readings["chart-dark"], renamed);
  assert.equal(readings["coral-light-contrast"], renamed);
  assert.equal(readings["pearl-light"], tree);
  assert.equal(readings["abyss-light"], undefined);
});

test("the cases are a vector a kit can port: a version, the settings, a reason for each, and every field shown", () => {
  assert.match(vector.version, /^\d+\.\d+\.\d+$/);
  assert.deepEqual(Object.keys(vector), ["version", "settings", "cases"]);
  assert.deepEqual(vector.settings, SAME_TREE_SETTINGS);
  for (const c of vector.cases) {
    assert.deepEqual(Object.keys(c).filter((k) => !["why", "tree", "changes", "missing", "differences"].includes(k)), [], c.why);
    assert.ok(c.why.trim().endsWith("."), `${JSON.stringify(c.why)}: say why in a sentence`);
    for (const s of c.missing ?? []) assert.ok(vector.settings.includes(s) && !(s in (c.changes ?? {})), `${c.why}: ${s} is missing and changed, or isn't a setting`);
    for (const d of c.differences) assert.ok(FIELDS.includes(d.field), `${c.why}: ${d.field}`);
  }
  for (const f of FIELDS) assert.ok(vector.cases.some((c) => c.differences.some((d) => d.field === f)), `no case shows ${f}`);
  assert.ok(vector.cases.some((c) => c.differences.length === 0), "a case where nothing differs");
  assert.ok(vector.cases.some((c) => Object.keys(c.changes ?? {}).some((s) => !vector.settings.includes(s))), "a case with a setting beyond the list");
});

test("the settings are every theme in light and in dark, then Pearl in light and in dark with increased contrast, and the themes are core's", () => {
  assert.deepEqual(SAME_TREE_THEMES, THEMES);
  assert.deepEqual(SAME_TREE_SETTINGS, [...THEMES.flatMap((t) => [`${t}-light`, `${t}-dark`]), "pearl-light-contrast", "pearl-dark-contrast"]);
});

test("sameTreeProblems says, for each setting, its first difference, how many more there are, and the fix", () => {
  const save = (over: Partial<TreeNode> = {}): TreeNode[] => [{ role: "group", name: "Draft", children: [{ role: "button", name: "Save", actions: ["press"], focus: 1, ...over }] }];
  const readings: Record<string, TreeNode[]> = Object.fromEntries(SAME_TREE_SETTINGS.map((s) => [s, save()]));
  assert.deepEqual(sameTreeProblems(readings), []);
  const fix = "Fix: find what reads the theme, the colour scheme or the contrast setting and changes this node, and make it change only how the node looks.";
  const say = (setting: string, tree: TreeNode[] | undefined) => sameTreeProblems({ ...readings, [setting]: tree });
  assert.deepEqual(say("abyss-dark", save({ name: "Save draft" })), [`Under abyss-dark, the button "Save" at 0.0 is named "Save draft". ${fix}`]);
  assert.deepEqual(say("abyss-dark", save({ role: "link" })), [`Under abyss-dark, the button "Save" at 0.0 has the role link. ${fix}`]);
  assert.deepEqual(say("abyss-dark", save({ states: ["disabled", "busy"] })), [`Under abyss-dark, the button "Save" at 0.0 reports [busy, disabled], where under pearl-light it reports []. ${fix}`]);
  assert.deepEqual(say("abyss-dark", save({ actions: [] })), [`Under abyss-dark, the button "Save" at 0.0 offers [], where under pearl-light it offers [press]. ${fix}`]);
  assert.deepEqual(say("abyss-dark", save({ focus: undefined })), [`Under abyss-dark, the button "Save" at 0.0 can't take focus, where under pearl-light it is number 1 in the focus order. ${fix}`]);
  assert.deepEqual(say("abyss-dark", save({ focus: 2 })), [`Under abyss-dark, the button "Save" at 0.0 is number 2 in the focus order, where under pearl-light it is number 1. ${fix}`]);
  assert.deepEqual(say("abyss-dark", [{ role: "group", name: "Draft" }]), [`Under abyss-dark, the button "Save" at 0.0 is gone. ${fix}`]);
  assert.deepEqual(say("abyss-dark", [...save(), { role: "status", name: "Saved" }]), [`Under abyss-dark, there is an extra status "Saved" at 1, which pearl-light doesn't have. ${fix}`]);
  assert.deepEqual(say("abyss-dark", undefined), ["There is no reading under abyss-dark. Fix: read the case's tree under every setting in SAME_TREE_SETTINGS."]);
  assert.deepEqual(say("coral-light", save({ role: "link", name: "Keep" })), [`Under coral-light, the button "Save" at 0.0 has the role link. It differs in 1 more place after that. ${fix}`]);
  const fromBase = say("pearl-light", save({ focus: undefined }));
  assert.equal(fromBase.length, SAME_TREE_SETTINGS.length - 1, "every other setting differs from Pearl in light's");
  assert.equal(fromBase[0], `Under pearl-dark, the button "Save" at 0.0 is number 1 in the focus order, where under pearl-light it can't take focus. ${fix}`);
});

test("a setting's reading is compared with Pearl in light's whatever its place among the readings' keys", () => {
  const tree: TreeNode[] = [{ role: "checkbox", name: "Remember me", states: ["checked"], focus: 1 }];
  const changed: TreeNode[] = [{ role: "checkbox", name: "Remember me", focus: 1 }];
  const forward: Record<string, TreeNode[]> = Object.fromEntries(SAME_TREE_SETTINGS.map((s) => [s, s === "brass-dark" ? changed : tree]));
  const backward = Object.fromEntries(Object.entries(forward).reverse());
  assert.deepEqual(treeDifferences(backward), treeDifferences(forward));
  assert.deepEqual(treeDifferences(forward), [{ setting: "brass-dark", path: [0], field: "states" }]);
});

test("the comparison imports nothing, so a kit or an app can vendor it alone", async () => {
  const source = await readFile(new URL("src/same-tree.mts", root), "utf8");
  assert.doesNotMatch(source, /^\s*import\b/m);
  assert.doesNotMatch(source, /\bfrom\s+["']/);
});

test("the rule's page names every setting in order, every field, and the cases' file", () => {
  let at = 0;
  for (const s of SAME_TREE_SETTINGS) {
    const found = page.indexOf(`\`${s}\``, at);
    assert.ok(found >= 0, `the page doesn't list ${s} after the one before it`);
    at = found;
  }
  for (const f of FIELDS) assert.ok(page.includes(`\`${f}\``), `the page doesn't name ${f}`);
  assert.ok(page.includes("same-tree.cases.json"));
});

test("the claim theme.same-tree covers every component, and every spec lists it", async () => {
  const set = JSON.parse(await readFile(new URL("standard/hx/components.claims.json", root), "utf8")) as { claims: { id: string; tier: string; appliesTo: string[] }[] };
  const claim = set.claims.find((c) => c.id === "theme.same-tree");
  assert.ok(claim);
  assert.equal(claim.tier, "must");
  assert.deepEqual(claim.appliesTo, HX_COMPONENTS);
  for (const name of HX_COMPONENTS) {
    const spec = await readFile(new URL(`standard/hx/components/${name}.spec.json`, root), "utf8").catch(() => undefined);
    if (spec) assert.ok((JSON.parse(spec) as { claims: string[] }).claims.includes("theme.same-tree"), `${name}.spec.json doesn't list theme.same-tree`);
  }
});

// Core's own web stylesheets: a theme is a stylesheet, and a stylesheet can change what assistive technology reads. A
// node CSS hides gives the empty string, ::before and ::after add their text to a name (accname 1.2, steps 2A and 2F),
// and reading-flow changes the order focus moves in (CSS Display 4). So what a theme, a colour scheme or a contrast
// setting sets, or feeds through a custom property, is limited to how a node looks.

/** The properties a theme, a colour scheme or a contrast setting may set or feed: colours, borders and corners, shadows and filters, the colour scheme, and transitions. */
const LOOKS = new Set([
  "color", "background", "background-color", "background-image",
  "border", "border-color", "border-style", "border-width", "border-radius", "corner-shape",
  "outline", "outline-color", "outline-offset", "outline-style", "outline-width",
  "box-shadow", "text-shadow", "text-decoration-color", "caret-color", "accent-color", "fill", "stroke",
  "opacity", "filter", "backdrop-filter", "-webkit-backdrop-filter", "color-scheme", "forced-color-adjust", "transition",
]);

interface CssDeclaration { file: string; within: string[]; property: string; value: string }

/** The end of the string or bracket that starts at `i`: a string ends at its unescaped quote, a bracket at its match, past strings inside it. */
function skip(css: string, i: number): number {
  const open = css[i]!;
  if (open === '"' || open === "'") {
    let j = i + 1;
    while (j < css.length && css[j] !== open) j += css[j] === "\\" ? 2 : 1;
    return j;
  }
  let depth = 0;
  for (let j = i; j < css.length; j++) {
    if (css[j] === '"' || css[j] === "'") j = skip(css, j);
    else if (css[j] === "(") depth++;
    else if (css[j] === ")" && --depth === 0) return j;
  }
  return css.length;
}

/** Every declaration in a stylesheet, with the rules and at-rules it sits in, outermost first; comments are dropped. */
function declarationsOf(file: string, css: string): CssDeclaration[] {
  const out: CssDeclaration[] = [];
  const within: string[] = [];
  let text = "";
  for (let i = 0; i < css.length; i++) {
    const c = css[i]!;
    if (css.startsWith("/*", i)) {
      const end = css.indexOf("*/", i + 2);
      if (end < 0) break;
      i = end + 1;
    } else if (c === '"' || c === "'" || c === "(") {
      const end = skip(css, i);
      text += css.slice(i, end + 1);
      i = end;
    } else if (c === "{") {
      within.push(text.trim());
      text = "";
    } else if (c === ";" || c === "}") {
      const m = /^(-{0,2}[A-Za-z][\w-]*)\s*:([\s\S]*)$/.exec(text.trim());
      if (m) out.push({ file, within: [...within], property: m[1]!.toLowerCase(), value: m[2]!.trim() });
      text = "";
      if (c === "}") within.pop();
    } else text += c;
  }
  return out;
}

/** Whether a declaration applies only under a theme, a colour scheme or a contrast setting, and so may differ between them. */
function bySetting(d: CssDeclaration): boolean {
  if (d.within.some((w) => /^@(font-face|property)\b/.test(w))) return false;
  if (/(^|\/)themes\//.test(d.file)) return true;
  return d.within.some((w) => (w.startsWith("@") ? /^@media\b.*\b(prefers-color-scheme|prefers-contrast|forced-colors)\b/.test(w) : /\.(dark|light)\b/.test(w)));
}

const reads = (value: string) => [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]!);

/** Whether a declaration reads only how long an animation takes or how it eases, which is motion: which animation plays is not. */
const isTiming = (property: string, variable: string) => /^animation(-duration|-timing-function)?$/.test(property) && /^--ouro-(duration|ease)-/.test(variable);

/** Each declaration in these stylesheets that lets a theme, a colour scheme or a contrast setting change more than how a node looks. */
function themeTreeProblems(files: Map<string, string>): string[] {
  const all = [...files].filter(([file]) => file.endsWith(".css")).flatMap(([file, css]) => declarationsOf(file, css));
  const fed = new Set(all.filter((d) => d.property.startsWith("--") && bySetting(d)).map((d) => d.property));
  // A custom property that reads one a setting sets is set by that setting too.
  for (let grew = true; grew; ) {
    grew = false;
    for (const d of all) {
      if (!d.property.startsWith("--") || fed.has(d.property) || !reads(d.value).some((v) => fed.has(v))) continue;
      fed.add(d.property);
      grew = true;
    }
  }
  const problems: string[] = [];
  for (const d of all) {
    if (d.property.startsWith("--") || LOOKS.has(d.property)) continue;
    const where = `${d.file}: ${[...d.within, d.property].join(" > ")}`;
    const feeding = reads(d.value).filter((v) => fed.has(v) && !isTiming(d.property, v));
    if (bySetting(d)) problems.push(`${where} applies under a theme, a colour scheme or a contrast setting, and ${d.property} can change more than how a node looks. Fix: set only colours, borders, shadows and filters there, or add ${d.property} to LOOKS if it only paints.`);
    else if (feeding.length) problems.push(`${where} reads ${feeding.join(", ")}, which a theme, a colour scheme or a contrast setting sets, and ${d.property} can change more than how a node looks. Fix: give ${d.property} a value no setting changes.`);
  }
  return problems;
}

test("core's web stylesheets let a theme, a colour scheme and a contrast setting change only how a node looks (theme.same-tree)", async () => {
  const files = await renderWeb();
  assert.ok([...files.keys()].filter((f) => f.startsWith("web/themes/")).length === THEMES.length);
  const all = [...files].filter(([f]) => f.endsWith(".css")).flatMap(([f, css]) => declarationsOf(f, css));
  assert.ok(all.filter(bySetting).length > 500, "the walker finds the themes' and modes' declarations");
  assert.ok(all.some((d) => d.property === "color-scheme" && bySetting(d)));
  assert.deepEqual(themeTreeProblems(files), []);
});

test("the stylesheet check catches a setting that hides, reorders, adds words or feeds a property that does", () => {
  const check = (css: Record<string, string>) => themeTreeProblems(new Map(Object.entries(css)));
  const caught = (css: Record<string, string>, property: string) => {
    const problems = check(css);
    assert.equal(problems.length, 1, problems.join("\n"));
    assert.match(problems[0]!, new RegExp(`> ${property} (applies|reads)`));
  };
  caught({ "web/ouro-base.css": ".dark .ouro-badge { display: none; }" }, "display");
  caught({ "web/themes/coral.css": ':root { --radius: 1rem; }\n.ouro-label::before { content: "★ "; }' }, "content");
  caught({ "web/ouro-base.css": "@layer base { @media (prefers-contrast: more) { .ouro-row { reading-flow: flex-visual; } } }" }, "reading-flow");
  caught({ "web/ouro-base.css": "@media (forced-colors: active) { .ouro-toolbar > :first-child { order: 2; } }" }, "order");
  caught({ "web/ouro-base.css": "@media (prefers-color-scheme: dark) { :root:where(:not(.light, .dark)) .ouro-hint { visibility: hidden; } }" }, "visibility");
  caught({ "web/themes/abyss.css": ":root { --ouro-tag-display: none; }", "web/ouro-base.css": ".ouro-tag { display: var(--ouro-tag-display, inline); }" }, "display");
  caught({ "web/ouro-theme.css": ".dark { --a: none; }\n:root { --b: var(--a); }\n.ouro-x { pointer-events: var(--b); }" }, "pointer-events");
  caught({ "web/themes/abyss.css": ":root { --ouro-arrival: ouro-hide; --ouro-duration-base: 1ms; }", "web/ouro-base.css": ".ouro-x { animation: var(--ouro-arrival) var(--ouro-duration-base); }" }, "animation");
  assert.deepEqual(check({
    "web/ouro-theme.css": "/* .dark { display: none; } */\n:root { --background: #fff; }\n.dark { --background: #000; color-scheme: dark; }\n.ouro-x::before { content: \"a;b{c}\"; display: block; }",
    "web/ouro-base.css": "@layer base { @media (prefers-contrast: more) { .ouro-card { border: 1px solid var(--foreground); background-color: var(--background); } } }\n.ouro-y { display: flex; padding: var(--space); }\n.ouro-z { animation: ouro-fade var(--ouro-duration-base) var(--ouro-ease-out); }",
    "web/themes/cookbook.css": '@font-face { font-family: "Fraunces"; src: url("../fonts/f.woff2") format("woff2"); font-display: swap; }\n:root { --radius: 0.5rem; --ouro-duration-base: 0.3s; --ouro-ease-out: linear; }',
  }), []);
});
