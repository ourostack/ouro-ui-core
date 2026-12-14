import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import { HX_COMPONENTS, loadHxClaimSet } from "../src/hx-claims.mts";
import { checkSpec, type ComponentSpec } from "../src/hx-specs.mts";

const dir = new URL("../standard/hx/components/", import.meta.url);
const read = async (name: string) => JSON.parse(await readFile(new URL(name, dir), "utf8"));
const schema = await read("component.schema.json");
const claims = loadHxClaimSet(JSON.parse(await readFile(new URL("../standard/hx/components.claims.json", import.meta.url), "utf8")));
const names = (await readdir(dir)).filter((n) => n.endsWith(".spec.json")).sort();
const specs = await Promise.all(names.map(read)) as ComponentSpec[];
const validate = new Ajv2020({ strict: true, allowUnionTypes: true, allErrors: true }).compile(schema);

test("each component a platform has built or specified has a spec", () => {
  assert.deepEqual(names, ["avatar.spec.json", "badge.spec.json", "button.spec.json", "card.spec.json", "checkbox.spec.json", "composer.spec.json", "confirm-dialog.spec.json", "conversation-list.spec.json", "description-list.spec.json", "dialog.spec.json", "field.spec.json", "immersive-controls.spec.json", "item-group.spec.json", "item.spec.json", "message-list.spec.json", "message.spec.json", "page-header.spec.json", "progress.spec.json", "reaction-bar.spec.json", "reorderable.spec.json", "segmented-control.spec.json", "select.spec.json", "separator.spec.json", "sheet.spec.json", "sidebar.spec.json", "skeleton.spec.json", "spinner.spec.json", "swipe-actions.spec.json", "switch.spec.json", "sync-status.spec.json", "tab-bar.spec.json", "table.spec.json", "tabs.spec.json", "text-field.spec.json"]);
  for (const s of specs) assert.ok((HX_COMPONENTS as readonly string[]).includes(s.name), s.name);
  for (const [i, s] of specs.entries()) assert.equal(`${s.name}.spec.json`, names[i]);
});

test("every spec matches the schema", () => {
  for (const s of specs) assert.ok(validate(s), `${s.name}: ${JSON.stringify(validate.errors)}`);
});

test("every spec's claims, tokens and cases agree with the claims and the API", () => {
  for (const s of specs) assert.deepEqual(checkSpec(s, claims), [], s.name);
});

test("the checker catches a wrong claim list, an unknown token and a case outside the API", () => {
  const badge = structuredClone(specs.find((s) => s.name === "badge")!);
  badge.claims = ["name.spoken"];
  badge.tokens["label"] = "{tone}-ink";
  badge.cases[0]!.props["tone"] = "teal";
  badge.cases[0]!.props["size"] = "lg";
  const problems = checkSpec(badge, claims).join("\n");
  assert.match(problems, /applies \["contrast\.text","name\.spoken","name\.well-formed","text\.reflows","theme\.same-tree"\]/);
  assert.match(problems, /"primary-ink", which is not a colour token/);
  assert.match(problems, /sets tone to "teal"/);
  assert.match(problems, /sets "size", which is not a property/);
});

test("the checker refuses a case whose names a screen reader couldn't speak well (name.well-formed)", () => {
  const button = structuredClone(specs.find((s) => s.name === "button")!);
  const [action, personOnly, outline] = button.cases as [ComponentSpec["cases"][number], ComponentSpec["cases"][number], ComponentSpec["cases"][number]];
  action.agent.name = "";
  personOnly.agent.name = "×";
  outline.agent.name = "Delete";
  const problems = checkSpec(button, claims).join("\n");
  assert.match(problems, /button: case action-write's name is empty, so a screen reader says only what kind of thing it is\. Fix:/);
  assert.match(problems, /button: case action-person-only's name holds no letter or number/);
  // The case shows "Delete list", so voice control listens for those words.
  assert.match(problems, /button: case destructive-outline's name leaves out "Delete list", the words it shows/);

  const field = structuredClone(specs.find((s) => s.name === "text-field")!);
  field.cases[0]!.agent.name = "Email, required, 3f2b1c9d8e7a6f5b4c3d2e1f0a9b8c7d6e5f4a3b";
  field.cases[1]!.agent.children![0]!.name = "";
  field.cases[2]!.agent.name = "Recipe\ntitle";
  const fieldProblems = checkSpec(field, claims).join("\n");
  assert.match(fieldProblems, /text-field: case email-with-description's name holds a hex id/);
  assert.match(fieldProblems, /text-field: case password's child 1, a button, has a name that is empty/);
  assert.match(fieldProblems, /text-field: case with-error's name breaks the line/);
});

test("the checker lets a group or words go unnamed, but names any it gives well formed", () => {
  const header = specs.find((s) => s.name === "page-header")!;
  assert.equal(header.cases[0]!.agent.name, "");
  assert.deepEqual(checkSpec(header, claims), []);
  const sheet = structuredClone(specs.find((s) => s.name === "sheet")!);
  sheet.cases[0]!.agent.name = "";
  sheet.cases[0]!.agent.children![0]!.name = "";
  assert.deepEqual(checkSpec(sheet, claims), []);
  sheet.cases[0]!.agent.children![1]!.name = "✕";
  sheet.cases[1]!.agent.name = "Preview ▸";
  assert.deepEqual(checkSpec(sheet, claims), ["sheet: case save-to-cookbook's child 2, a button, has a name that holds no letter or number, so a screen reader reads out symbols and a person using voice control has nothing to say. Fix: words, such as \"Close\" for ×."]);
  const image = structuredClone(specs.find((s) => s.cases.some((c) => c.agent.role === "image"))!);
  const pictured = image.cases.find((c) => c.agent.role === "image")!;
  pictured.agent.name = " ";
  assert.match(checkSpec(image, claims).join("\n"), new RegExp(`case ${pictured.id}'s name is empty`));
});
