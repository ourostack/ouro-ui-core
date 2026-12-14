import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import { HX_COMPONENTS, loadHxClaimSet } from "../src/hx-claims.mts";
import { checkSpec, type ComponentSpec, type FocusStop } from "../src/hx-specs.mts";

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
  assert.match(problems, /applies \["contrast\.text","focus\.order","name\.spoken","name\.well-formed","text\.reflows","theme\.same-tree"\]/);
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
  // The focus order names the button by its name too.
  sheet.cases[0]!.focusOrder = sheet.cases[0]!.focusOrder.map((stop) => ("name" in stop && stop.name === "Close" ? { ...stop, name: "✕" } : stop));
  sheet.cases[1]!.agent.name = "Preview ▸";
  assert.deepEqual(checkSpec(sheet, claims), ["sheet: case save-to-cookbook's child 2, a button, has a name that holds no letter or number, so a screen reader reads out symbols and a person using voice control has nothing to say. Fix: words, such as \"Close\" for ×."]);
  const image = structuredClone(specs.find((s) => s.cases.some((c) => c.agent.role === "image"))!);
  const pictured = image.cases.find((c) => c.agent.role === "image")!;
  pictured.agent.name = " ";
  assert.match(checkSpec(image, claims).join("\n"), new RegExp(`case ${pictured.id}'s name is empty`));
});

test("the schema requires each case's focus order, made of stops a person operates and slots (focus.order)", () => {
  const button = structuredClone(specs.find((s) => s.name === "button")!);
  delete (button.cases[0] as Partial<ComponentSpec["cases"][number]>).focusOrder;
  assert.equal(validate(button), false);
  assert.ok(validate.errors?.some((e) => e.keyword === "required" && e.params["missingProperty"] === "focusOrder"), JSON.stringify(validate.errors));
  // A heading is read, not stopped on; a stop has a name; it is a node or a slot, never both; slots are camelCase.
  for (const stop of [{ role: "heading", name: "Add to list" }, { role: "button", name: "" }, { role: "button", name: "Add to list", slot: "icon" }, { slot: "Icon" }]) {
    const copy = structuredClone(specs.find((s) => s.name === "button")!);
    copy.cases[0]!.focusOrder = [stop as FocusStop];
    assert.equal(validate(copy), false, JSON.stringify(stop));
  }
});

test("the checker holds each case's focus order to its agent tree, in the order the tree reads (focus.order)", () => {
  const field = structuredClone(specs.find((s) => s.name === "text-field")!);
  const password = field.cases.find((c) => c.id === "password")!;
  assert.deepEqual(password.focusOrder, [{ role: "textbox", name: "Password" }, { role: "button", name: "Show password" }]);
  password.focusOrder = [{ role: "button", name: "Show password" }, { role: "textbox", name: "Password" }, { role: "button", name: "Hide password" }, { role: "button", name: "Show password" }];
  assert.deepEqual(checkSpec(field, claims), [
    `text-field: case password's focus order reaches the textbox "Password" after something the agent tree reads after it. Fix: follow the tree's order, which is the order a screen reader reads.`,
    `text-field: case password's focus order names the button "Hide password", which its agent tree doesn't have. Fix: name a node of the tree by its role and name, or a slot.`,
    `text-field: case password's focus order lists the button "Show password" twice. Fix: list each stop once.`,
  ]);

  const button = structuredClone(specs.find((s) => s.name === "button")!);
  const write = button.cases[0]!;
  write.focusOrder = [];
  const left = `button: case action-write's focus order leaves out the button "Add to list", which takes focus. Fix: list it, or mark it focusable: false if Tab passes it by.`;
  assert.deepEqual(checkSpec(button, claims), [left]);
  // A button takes focus unless its tree says it doesn't.
  delete write.agent.focusable;
  assert.deepEqual(checkSpec(button, claims), [left]);
  write.agent.focusable = false;
  assert.deepEqual(checkSpec(button, claims), []);
  write.focusOrder = [{ role: "button", name: "Add to list" }];
  assert.deepEqual(checkSpec(button, claims), [`button: case action-write's focus order names the button "Add to list", which its agent tree marks focusable: false. Fix: leave it out, or make it focusable.`]);
});

test("the checker takes a slot as a stop only when the spec has it, the case fills it and assistive technology reaches it (focus.order)", () => {
  const sheet = structuredClone(specs.find((s) => s.name === "sheet")!);
  sheet.cases[0]!.focusOrder.unshift({ slot: "header" });
  sheet.cases[1]!.focusOrder.unshift({ slot: "content" });
  assert.deepEqual(checkSpec(sheet, claims), [
    `sheet: case save-to-cookbook's focus order names slot "header", which the spec doesn't have. Fix: use content, footer.`,
    `sheet: case beside-page's focus order names slot "content", which the case leaves empty. Fix: fill it, or leave it out.`,
  ]);
  const button = structuredClone(specs.find((s) => s.name === "button")!);
  button.cases[0]!.slots = { icon: "Plus" };
  button.cases[0]!.focusOrder.push({ slot: "icon" });
  assert.deepEqual(checkSpec(button, claims), [`button: case action-write's focus order names slot "icon", which is hidden from assistive technology, so nothing in it takes focus. Fix: leave it out.`]);
});

test("the checker asks every spec for focus.order, and one that reports what a person does for keyboard.operable and its keys", () => {
  /** The claim set with one claim no longer covering one component, so only the rule under test can object. */
  const without = (id: string, name: string) => {
    const set = structuredClone(claims);
    const claim = set.claims.find((c) => c.id === id)!;
    claim.appliesTo = claim.appliesTo.filter((n) => n !== name);
    return set;
  };
  const spinner = structuredClone(specs.find((s) => s.name === "spinner")!);
  spinner.claims = spinner.claims.filter((id) => id !== "focus.order");
  assert.deepEqual(checkSpec(spinner, without("focus.order", "spinner")), [`spinner: doesn't list focus.order, which covers every spec. Fix: add "spinner" to that claim's appliesTo and the spec's claims.`]);
  const select = structuredClone(specs.find((s) => s.name === "select")!);
  select.claims = select.claims.filter((id) => id !== "keyboard.operable");
  assert.deepEqual(checkSpec(select, without("keyboard.operable", "select")), [`select: reports press, change, but doesn't list keyboard.operable. Fix: add "select" to that claim's appliesTo and the spec's claims, and say in accessibility.keyboard how the keyboard does each.`]);
  const button = structuredClone(specs.find((s) => s.name === "button")!);
  delete button.accessibility.keyboard;
  assert.deepEqual(checkSpec(button, claims), [`button: keyboard.operable covers it, but accessibility.keyboard doesn't say what the keyboard does. Fix: name its tab stops and the keys that press, move and close it.`]);
});

test("focus.order covers exactly the specified components, keyboard.operable each one a person operates, and focus.returns each one that opens over the page", () => {
  const applies = (id: string) => [...claims.claims.find((c) => c.id === id)!.appliesTo].sort();
  assert.deepEqual(applies("focus.order"), specs.map((s) => s.name).sort());
  // Empty, Alert and Toast have no spec yet, and each draws a button.
  assert.deepEqual(applies("keyboard.operable"), [...specs.filter((s) => s.events.length > 0).map((s) => s.name), "empty", "alert", "toast"].sort());
  assert.deepEqual(applies("focus.returns"), ["confirm-dialog", "conversation-list", "dialog", "reorderable", "select", "sheet", "swipe-actions"]);
});
