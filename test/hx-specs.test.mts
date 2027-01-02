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
  assert.deepEqual(names, ["avatar.spec.json", "badge.spec.json", "button.spec.json", "card.spec.json", "centered.spec.json", "checkbox.spec.json", "composer.spec.json", "confirm-dialog.spec.json", "conversation-list.spec.json", "description-list.spec.json", "dialog.spec.json", "drawing-pad.spec.json", "emoji-picker.spec.json", "empty.spec.json", "field.spec.json", "immersive-controls.spec.json", "item-group.spec.json", "item.spec.json", "message-list.spec.json", "message.spec.json", "otp-field.spec.json", "page-header.spec.json", "page.spec.json", "picture.spec.json", "progress.spec.json", "reacted-by.spec.json", "reaction-bar.spec.json", "reaction-ring.spec.json", "reaction.spec.json", "reorderable.spec.json", "segmented-control.spec.json", "select.spec.json", "separator.spec.json", "sheet.spec.json", "sidebar.spec.json", "skeleton.spec.json", "spinner.spec.json", "swipe-actions.spec.json", "switch.spec.json", "sync-status.spec.json", "tab-bar.spec.json", "tab-view.spec.json", "tab.spec.json", "table.spec.json", "tabs.spec.json", "text-field.spec.json", "toast.spec.json", "two-pages.spec.json", "update-surface.spec.json"]);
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

test("the checker catches an agent action that reports no event or is allowed in a state the spec doesn't have", () => {
  const update = structuredClone(specs.find((s) => s.name === "update-surface")!);
  update.agent!.actions[0]!.event = "refresh";
  update.agent!.actions[1]!.states = ["downloading"];
  const problems = checkSpec(update, claims).join("\n");
  assert.match(problems, /agent action check names event "refresh", which the spec doesn't have\. Fix: use check, download/);
  assert.match(problems, /agent action download is allowed in "downloading", which is not a value of its state property\. Fix: use notChecked/);
});

test("a description an agent reads is the one its case sets", () => {
  const button = structuredClone(specs.find((s) => s.name === "button")!);
  const hinted = button.cases.find((c) => c.agent.description !== undefined)!;
  assert.deepEqual(checkSpec(button, claims), []);
  hinted.agent.description = "Something else.";
  assert.match(checkSpec(button, claims).join(), /case says-what-it-does's agent reads a description the case doesn't set\. Fix:/);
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
  sheet.cases.find((c) => c.id === "beside-page")!.agent.name = "Preview ▸";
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

test("a platform whose Tab stops differ lists its own for that case and says why (focus.order)", () => {
  const list = structuredClone(specs.find((s) => s.name === "message-list")!);
  const web = list.platforms!["web"]!;
  assert.deepEqual(web.focusOrder!["two-messages"], [{ role: "listitem", name: "You, 9:42, On my way." }]);
  // The shared cases stay as they are, for the kits where Tab passes the messages by.
  assert.deepEqual(list.cases.map((c) => c.focusOrder), [[], [{ role: "button", name: "Load older messages" }]]);
  web.focusOrder = {
    "two-messages": [{ role: "listitem", name: "You, 9:42, On my way." }, { role: "listitem", name: "Ana, 9:41, See you at noon." }],
    "older-available": [{ role: "button", name: "Load older messages" }],
    "no-messages": [],
  };
  delete web.deviations;
  assert.deepEqual(checkSpec(list, claims), [
    "message-list: web has its own focus order and no deviations. Fix: say in its deviations what differs and why.",
    `message-list: web's focus order for case two-messages reaches the listitem "Ana, 9:41, See you at noon." after something the agent tree reads after it. Fix: follow the tree's order, which is the order a screen reader reads.`,
    "message-list: web's focus order for case older-available is the case's own. Fix: remove it.",
    `message-list: web's focus order names case "no-messages", which the spec doesn't have. Fix: use two-messages, older-available.`,
  ]);

  // Web's Retry isn't in the shared tree, because Windows and Android don't draw it; its name still has to be one a person can say.
  const message = structuredClone(specs.find((s) => s.name === "message")!);
  const own = message.platforms!["web"]!.focusOrder!;
  assert.deepEqual(own, { "own-failed": [{ role: "button", name: "Retry" }] });
  own["own-failed"] = [{ role: "button", name: "↻" }];
  const problems = checkSpec(message, claims);
  assert.equal(problems.length, 1);
  assert.match(problems[0]!, /^message: web's focus order for case own-failed names the button "↻", whose name holds no letter or number/);

  // Only a control may be missing from the shared tree: a row that is missing is a misspelled one.
  const misspelled = structuredClone(specs.find((s) => s.name === "message-list")!);
  misspelled.platforms!["web"]!.focusOrder!["two-messages"] = [{ role: "listitem", name: "You, 9:42, On my wya." }];
  assert.match(checkSpec(misspelled, claims).join("\n"), /^message-list: web's focus order for case two-messages names the listitem "You, 9:42, On my wya\.", which its agent tree doesn't have\./);

  // A platform can't leave out the control the case is.
  const button = structuredClone(specs.find((s) => s.name === "button")!);
  button.platforms!["windows"] = { type: "OuroButton", deviations: ["Tab passes it by."], focusOrder: { "action-write": [] } };
  assert.deepEqual(checkSpec(button, claims), [`button: windows's focus order for case action-write leaves out the button "Add to list", which takes focus. Fix: list it, or mark it focusable: false if Tab passes it by.`]);

  // The schema holds a platform's stops to the same shape as a case's.
  own["own-failed"] = [{ role: "heading", name: "Not sent" }];
  assert.equal(validate(message), false);
});

test("a platform may draw one text box as several with their own names, and still has to list one", () => {
  const code = structuredClone(specs.find((s) => s.name === "otp-field")!);
  assert.deepEqual(checkSpec(code, claims), []);
  code.platforms!["web"]!.focusOrder!["wrong-code"] = [];
  assert.deepEqual(checkSpec(code, claims), [`otp-field: web's focus order for case wrong-code leaves out the textbox "Six-digit code", which takes focus. Fix: list it, or mark it focusable: false if Tab passes it by.`]);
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
  sheet.cases.find((c) => c.id === "beside-page")!.focusOrder.unshift({ slot: "content" });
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
  // Alert has no spec yet, and draws a button. Empty's button is a child that reports its own press.
  assert.deepEqual(applies("keyboard.operable"), [...specs.filter((s) => s.events.length > 0).map((s) => s.name), "empty", "alert"].sort());
  assert.deepEqual(applies("focus.returns"), ["confirm-dialog", "conversation-list", "dialog", "emoji-picker", "reaction-ring", "reorderable", "select", "sheet", "swipe-actions"]);
});

test("Button, Dialog, Select, Sheet and Switch have behaviour cases, and the schema refuses a malformed one", () => {
  assert.deepEqual(specs.filter((s) => s.behaviour).map((s) => s.name), ["button", "dialog", "select", "sheet", "switch"]);
  const select = specs.find((s) => s.name === "select")!;
  const withStep = (step: Record<string, unknown>) => {
    const copy = structuredClone(select);
    (copy.behaviour![0]!.steps as unknown[])[0] = step;
    return copy;
  };
  const then = { state: { expanded: true }, fires: [], focus: { slot: "options", name: "Starter" }, announce: [] };
  assert.ok(validate(withStep({ input: { origin: "keyboard", key: "ArrowDown" }, then })), JSON.stringify(validate.errors));
  // A pointer can press outside, but assistive technology presses something; a key goes where focus is, so it has no
  // target; keys go by their names; a dismiss is assistive technology's; and a step says what it announces, if nothing.
  for (const input of [{ origin: "assistive-technology", press: "outside" }, { origin: "keyboard", key: "Enter", press: { role: "button", name: "Course" } }, { origin: "keyboard", key: "Down" }, { origin: "pointer", dismiss: true }, { origin: "voice", press: { role: "button", name: "Course" } }]) {
    assert.equal(validate(withStep({ input, then })), false, JSON.stringify(input));
  }
  for (const bad of [{ ...then, announce: undefined }, { ...then, state: {} }, { ...then, fires: [{ event: "close", reason: "back" }] }, { ...then, focus: { role: "button", name: "Course", slot: "options" } }, { ...then, focus: { role: "heading", name: "Course" } }]) {
    assert.equal(validate(withStep({ input: { origin: "keyboard", key: "ArrowDown" }, then: bad })), false, JSON.stringify(bad));
  }
  const sheet = structuredClone(specs.find((s) => s.name === "sheet")!);
  assert.ok(validate(sheet), JSON.stringify(validate.errors));
  const drag = { target: { slot: "content" }, direction: "down", distance: 0.8, durationMs: 200, scroll: "top" };
  for (const bad of [
    { ...drag, target: { slot: "content", name: "Apple" } }, { ...drag, direction: "up" },
    { ...drag, distance: 0 }, { ...drag, distance: 1.1 }, { ...drag, durationMs: 0 },
    { ...drag, scroll: "bottom" }, { ...drag, durationMs: undefined }, { ...drag, extra: true },
  ]) {
    (sheet.behaviour![0]!.steps as unknown[])[0] = { input: { origin: "pointer", drag: bad }, then: { fires: [], announce: [] } };
    assert.equal(validate(sheet), false, JSON.stringify(bad));
  }
  (sheet.behaviour![0]!.steps as unknown[])[0] = { input: { origin: "keyboard", drag }, then: { fires: [], announce: [] } };
  assert.equal(validate(sheet), false);
});

test("a drag must target a slot filled by its starting case", () => {
  const sheet = structuredClone(specs.find((s) => s.name === "sheet")!);
  const input = sheet.behaviour![0]!.steps[0]!.input;
  assert.ok("drag" in input);
  input.drag.target.slot = "footer";
  assert.ok(checkSpec(sheet, claims).some((p) => p.includes('drags slot "footer", which case scrolling-cookbooks leaves empty')));
});

test("the checker holds each behaviour case to the case it starts from, and to where focus is around every key", () => {
  const select = structuredClone(specs.find((s) => s.name === "select")!);
  const [keys, escape, pointer, at] = select.behaviour!;
  keys!.start.case = "nope";
  (escape!.steps[1]!.then as { focus?: unknown }).focus = { slot: "options", name: "Dessert" };
  delete (escape!.steps[2]!.then as { focus?: unknown }).focus;
  (pointer!.steps[1]!.then.fires as unknown[]).unshift({ event: "press", origin: "pointer" });
  (at!.steps[0]!.input as { press: unknown }).press = { role: "button", name: "Courses" };
  assert.deepEqual(checkSpec(select, claims), [
    `select: behaviour keys-choose-an-option starts from case "nope", which the spec doesn't have. Fix: use course, chosen-with-error.`,
    `select: behaviour escape-keeps-the-choice's step 2 lands focus on "Dessert" in slot options, which case chosen-with-error fills with "Starter, Main". Fix: name one of its items.`,
    `select: behaviour escape-keeps-the-choice's step 3 presses Escape, but doesn't say where focus lands. Fix: give its focus, since the next key goes there.`,
    `select: behaviour escape-keeps-the-choice's step 4 presses Enter, but the case doesn't say where focus is before it. Fix: give step 3's focus.`,
    `select: behaviour pointer-chooses-an-option's step 2 fires press, but on a control with a change event a press is how a person operates it, and the app hears the change. Fix: list the change it makes, or nothing.`,
    `select: behaviour assistive-technology-chooses-an-option's step 1 presses the button "Courses", which is neither a node of case course's agent tree nor the opener. Fix: name one of them by its role and name, or a slot.`,
  ]);

  const button = structuredClone(specs.find((s) => s.name === "button")!);
  const [keyboard, , assistive] = button.behaviour!;
  keyboard!.start.opener = { role: "button", name: "Add to list" };
  (keyboard!.steps[0]!.then.fires as unknown[])[0] = { event: "press", origin: "pointer" };
  (keyboard!.steps[1]!.then as { state?: unknown }).state = { checked: true };
  (keyboard!.steps[1]!.then.fires as unknown[]).push({ event: "change", value: true });
  assistive!.id = keyboard!.id;
  assistive!.steps = [{ input: { origin: "pointer", press: { slot: "icon" } }, then: { fires: [], announce: [] } }];
  assert.deepEqual(checkSpec(button, claims), [
    `button: behaviour enter-and-space-press-it's opener is the button "Add to list", which case action-write's agent tree has too. Fix: name the opener apart from the component.`,
    `button: behaviour enter-and-space-press-it's step 1 fires press with origin "pointer", but its input's origin is "keyboard". Fix: a press carries the origin it arrived by.`,
    `button: behaviour enter-and-space-press-it's step 2 says what an agent reads as checked, but the spec has no checked property. Fix: leave it out.`,
    `button: behaviour enter-and-space-press-it's step 2 fires "change", which is not one of the spec's events. Fix: use press.`,
    `button: behaviour enter-and-space-press-it is listed twice. Fix: give each behaviour case its own id.`,
    `button: behaviour enter-and-space-press-it's step 1 presses slot "icon", which is hidden from assistive technology, so nothing in it can be pressed or take focus. Fix: name something else.`,
    `button: no behaviour case replays an input from assistive-technology. Fix: add one, since every origin must do what the others do.`,
  ]);

  const dialog = structuredClone(specs.find((s) => s.name === "dialog")!);
  const closeButton = dialog.behaviour!.find((b) => b.id === "close-button-closes-it")!;
  closeButton.start.focus = { role: "button", name: "Open" };
  (closeButton.steps[0]!.then as { focus?: unknown }).focus = { slot: "content" };
  (closeButton.steps[1]!.then as { focus?: unknown }).focus = { slot: "header" };
  assert.deepEqual(checkSpec(dialog, claims), [
    `dialog: behaviour close-button-closes-it starts with focus on the button "Open", which is neither a node of case hidden-title's agent tree nor the opener. Fix: name one of them by its role and name, or a slot.`,
    `dialog: behaviour close-button-closes-it's step 1 lands focus on slot "content", which case hidden-title leaves empty. Fix: start from a case that fills it.`,
    `dialog: behaviour close-button-closes-it's step 2 lands focus on slot "header", which the spec doesn't have. Fix: use content, footer.`,
  ]);
});
