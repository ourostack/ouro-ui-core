import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import { readScreenCases, screenResults } from "../scripts/screen-conformance.mts";
import { COMPONENTS, INPUT_COMPONENTS, validateTree, type Catalog, type ComposedNode } from "../src/composed.mts";
import type { ComponentSpec } from "../src/hx-specs.mts";
import { BUTTON_ICONS, fillColors, SCREEN_COMPONENTS, screenCatalog, screenEventProblems, screenPartProblems, screenTreeProblems, type ScreenPart } from "../src/screen.mts";

const { cases } = await readScreenCases();
const component = async (name: string) => JSON.parse(await readFile(new URL(`../standard/hx/components/${name}`, import.meta.url), "utf8"));
const button = (await component("button.spec.json")) as ComponentSpec;
const validate = new Ajv2020({ strict: true, allowUnionTypes: true }).compile(await component("component.schema.json"));

test("the rules give every screen case the problems it says", () => {
  for (const { why, expected, got } of screenResults(cases)) assert.deepEqual(got, expected, why);
});

test("the cases hold accepted and refused ones of each kind", () => {
  for (const list of [cases.catalogs, cases.trees, cases.events]) for (const ok of [true, false]) assert.ok((list as { problems: unknown[] }[]).some((c) => (c.problems.length === 0) === ok));
});

// Core draws nothing, so this only keeps the changes from asking a kit for something that contradicts the rest.
test("each change to two pages keeps what was typed, and focus is on a page that shows", () => {
  for (const { why, screen, steps } of cases.changes) {
    const { children } = cases.screens[screen]!;
    assert.deepEqual(screenTreeProblems(screenCatalog(), cases.screens[screen]), []);
    let typed = Object.fromEntries(children.flatMap((p) => p.children).filter((c) => c.component === "Screen.TextField").map((c) => [c.id, c.props.text]));
    for (const step of steps) {
      assert.equal(Object.keys(step.do).length, 1, why);
      if (step.do.type) typed = { ...typed, [step.do.type.id]: step.do.type.text };
      assert.deepEqual(step.typed, typed, why);
      const on = children.find((p) => p.id === step.focus || p.children.some((c) => c.id === step.focus));
      assert.ok(step.focus === null || step.reads.includes(on!.id), why);
    }
  }
});

// Core measures nothing, so this only keeps the cases from asking for a place the spec doesn't give a part.
test("each centred case says where every part of its page goes, as the spec has it", () => {
  for (const { why, screen, ...places } of cases.centered) {
    const tree = cases.screens[screen]!;
    assert.deepEqual(screenTreeProblems(screenCatalog(cases.parts), tree), [], why);
    const want: Record<"centered" | "fills" | "starts", string[]> = { centered: [], fills: [], starts: [] };
    const words: string[] = [];
    const visit = (parent: ComposedNode): void => {
      for (const c of parent.children) {
        const row = (n: ComposedNode): boolean => n.component === "Stack" && n.props["direction"] === "horizontal";
        if (c.component !== "Screen.Centered" && !row(c)) want[["Card", "Stack"].includes(c.component) ? "fills" : parent.component === "Screen.Centered" || row(parent) ? "centered" : "starts"].push(c.id);
        if (["Heading", "Text"].includes(c.component)) words.push(c.id);
        visit(c);
      }
    };
    visit(tree);
    assert.deepEqual({ centered: places.centered, fills: places.fills, starts: places.starts }, want, why);
    assert.ok(places.wraps.every((id) => words.includes(id)), why);
  }
});

// The rule gives the pages; what a person reaches on them, and where focus goes, is the kit's, so this checks the cases agree with the trees.
test("each fade lets a person use the newest page only, and moves focus once for each change of page", () => {
  for (const { why, steps } of cases.fades) {
    let root: ComposedNode | undefined;
    for (const step of steps) {
      assert.equal(Object.keys(step.do).length, 1, why);
      const before = root;
      if (step.do.screen !== undefined) root = cases.screens[step.do.screen]!;
      assert.deepEqual(screenTreeProblems(screenCatalog(), root), [], why);
      const page = root!.component === "Screen.TabView" ? root!.children.find((t) => t.id === root!.props.current)!.children[0]! : root!;
      assert.equal(step.current, root!.id, why);
      assert.deepEqual(step.uses, page.children.filter((c) => c.component !== "Heading").map((c) => c.id), why);
      const heading = page.children.find((c) => c.component === "Heading" && c.props.level === 1);
      const arrives = before !== undefined && before.id !== root!.id;
      assert.equal(step.focus, !arrives ? step.do.type?.id ?? null : root!.props.fadesIn === true ? page.props.show ?? heading?.id ?? page.id : undefined, why);
      assert.equal(step.typed !== undefined, page.children.some((c) => c.component === "Screen.TextField"), why);
    }
  }
});

test("the shared appearance case also validates as an app's own screen, with no new styling props", async () => {
  const { expect } = JSON.parse(await readFile(new URL("../standard/hx/a2ui/conformance/cases/appearance.json", import.meta.url), "utf8")) as { expect: { surfaces: { appearance: ComposedNode } } };
  const catalog = screenCatalog();
  const tree = expect.surfaces.appearance;
  assert.deepEqual(screenTreeProblems(catalog, tree), []);
  for (const [id, prop, value] of [["root", "radius", 18], ["section", "fontSize", 20], ["badge", "fill", "#dddde0"]] as const) {
    const styled = structuredClone(tree);
    const node = styled.id === id ? styled : styled.children.find((n) => n.id === id)!;
    node.props[prop] = value;
    assert.ok(screenTreeProblems(catalog, styled).some((p) => p.path.endsWith(`/props/${prop}`)), `${id}: ${prop} is a rendering rule, not a tree property`);
  }
});

// Screen.Button is button.spec.json's, less the action a screen doesn't have, plus exact. Its icon names what goes in the spec's slot of that name. A tree has no press handler, so
// Screen.Item says it's pressable, and its slots are ids of its children. A part without slots has one place, its children.
// A prop of words has no default in a tree, so the kit has the spec's, such as Cancel.
// Screen.TextField's and Screen.OtpField's value is text, with the edit it answers, because typing runs ahead of the app.
// Screen.OtpField is always six digits, so it leaves out the spec's length.
// Screen.Sheet leaves out what only some kits' sheets have, a side and a sheet that isn't modal, and what a press outside does.
// Screen.SwipeActions' actions are buttons, so the spec's lists of labels are slots, and each button has its own tone, as that spec says.
test("each of Ouro's screen parts has its component spec's props and events", async () => {
  for (const [name, part] of Object.entries(SCREEN_COMPONENTS)) {
    const file = name.replace("Screen.", "").replace(/(?<=[a-z])(?=[A-Z])/g, "-").toLowerCase();
    const spec = (await component(`${file}.spec.json`)) as ComponentSpec;
    const inSlots = spec.properties.filter((p) => part.slots?.includes(p.name)).map((p) => p.name);
    const typed = ["Screen.TextField", "Screen.OtpField"].includes(name);
    const shared = spec.properties.filter((p) => p.type !== "action" && !(typed && p.name === "value") && !(name === "Screen.OtpField" && p.name === "length") && !(name === "Screen.Sheet" && ["closeOnOutsidePress", "side", "modal"].includes(p.name)) && !inSlots.includes(p.name) && !(part.buttonsOnly && p.name === "tone"));
    if (typed) assert.deepEqual([part.props.text?.type, part.props.edit?.type], [{ kind: "string" }, { kind: "string" }]);
    const given = Object.entries(part.props).filter(([key]) => !(typed && ["text", "edit"].includes(key)) && !(name === "Screen.Button" && key === "icon") && !["exact", "pressable", "children", ...(part.slots ?? [])].includes(key)).map(([key, p]) => [key, p.type.kind, "values" in p.type ? p.type.values : undefined, "default" in p.type ? p.type.default : undefined]);
    for (const p of shared) assert.equal(part.props[p.name]?.required ?? false, p.required ?? false, `${name}'s ${p.name}`);
    assert.deepEqual(given, shared.map((p) => [p.name, p.type, p.values, p.type === "string" ? undefined : p.default]), name);
    assert.deepEqual([...(part.slots ?? []), ...(part.props.children ? [part.slots ? "content" : spec.slots[0]?.name] : [])].sort(), part.slots || part.props.children ? [...spec.slots.map((s) => s.name), ...inSlots].sort() : [], `${name}'s slots`);
    for (const [event, e] of Object.entries(part.events ?? {})) {
      const declared = spec.events.find((s) => s.name === event);
      assert.ok(declared, `${name}'s ${event} is in ${file}.spec.json`);
      const types = (value: Readonly<Record<string, { type: string }>> = {}) => Object.fromEntries(Object.entries(value).map(([key, f]) => [key, f.type]));
      assert.deepEqual(types(e.value), types(declared.value), `${name}'s ${event}`);
    }
  }
});

// Every seventeenth step of each channel, and every grey, where black and white words come closest to being as good as each other.
test("words on a colour of the app's own are readable at rest, under a pointer and held down", () => {
  const channel = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const light = (hex: string) => [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => sum + weight * channel(parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255), 0.05);
  const contrast = (a: string, b: string) => Math.max(light(a), light(b)) / Math.min(light(a), light(b));
  const byte = (n: number) => n.toString(16).padStart(2, "0");
  const steps = Array.from({ length: 16 }, (_, i) => byte(i * 17));
  const colors = [...steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => `#${r}${g}${b}`))), ...Array.from({ length: 256 }, (_, i) => `#${byte(i).repeat(3)}`)];
  for (const color of colors) for (const [moreContrast, least] of [[false, 4.5], [true, 7]] as const) {
    const { fill, words, hover, pressed } = fillColors(color, moreContrast);
    if (!moreContrast) assert.equal(fill, color);
    assert.equal(new Set([fill, hover, pressed]).size, 3, `${color}'s shades can be told apart`);
    for (const shade of [fill, hover, pressed]) assert.ok(contrast(words, shade) >= least, `${words} on ${shade}, from ${color}`);
  }
  assert.throws(() => fillColors("green"), /isn't #/);
});

test("a screen's catalog holds what only shows things, Ouro's parts and the app's", () => {
  const { components } = screenCatalog(cases.parts);
  const shown = Object.keys(COMPONENTS).filter((name) => !INPUT_COMPONENTS.includes(name));
  assert.deepEqual(Object.keys(components), [...shown, ...Object.keys(SCREEN_COMPONENTS), ...Object.keys(cases.parts)]);
});

test("a screen's catalog is not an agent's, to TypeScript either", () => {
  const catalog = screenCatalog();
  // @ts-expect-error A ScreenCatalog has no catalogId and no actions, so nothing that takes an agent's catalog takes it.
  const asAgents: Catalog = catalog;
  // @ts-expect-error The same, passed straight to a function.
  assert.throws(() => validateTree(catalog, { id: "a", component: "ActionButton", props: { action: "x" }, children: [] }) && asAgents.actions.x);
});

const props = { name: { description: "Its name.", type: { kind: "string" } }, options: { description: "Where it stops.", type: { kind: "strings" } } };
const part = (over: object): Record<string, unknown> => ({ "App.Wheel": { description: "A wheel.", namedBy: "name", props, events: { pick: { description: "It stopped.", value: { option: { description: "Where.", type: "string", names: "options" } } } }, ...over } });
const event = (value: object) => ({ events: { pick: { description: "It stopped.", value } } });

test("an app's own parts are refused for each thing they get wrong, and taken when right", () => {
  assert.deepEqual(screenPartProblems(part({})), []);
  assert.deepEqual(screenPartProblems({ "App.Card": { description: "The app's own.", props: {} } }), [], "the dot keeps it apart from HX's Card");
  const wrong: [unknown, RegExp][] = [
    [[], /object of/],
    [{ Wheel: part({})["App.Wheel"] }, /component Wheel: .*App\.Wheel/],
    [{ "Screen.Wheel": part({})["App.Wheel"] }, /App\. and then/],
    [part({ props: { name: { description: "Its name.", type: { kind: "path" } } } }), /component App\.Wheel: prop name is path/],
    [part({ covers: "yes" }), /covers is true or false/],
    [{ "App.big wheel": part({})["App.Wheel"] }, /App\. and then/],
    [part({ exact: "yes" }), /exact is true or false/],
    [part({ cover: true }), /has no cover; it holds/],
    [part({ slots: ["options"] }), /slots lists its string and strings props/],
    [part({ slots: ["children"], props: { ...props, children: { description: "What it holds.", type: { kind: "children" } } } }), /slots lists its string and strings props/],
    [part({ slots: ["name"], props: { ...props, children: { description: "What it holds.", type: { kind: "children" } } } }), /can't be both a slot and namedBy/],
    [part({ slots: ["options"], showsOnly: ["name"], props: { ...props, children: { description: "What it holds.", type: { kind: "children" } } } }), /showsOnly lists some of its slots/],
    [part({ slots: ["options"], buttonsOnly: ["name"], props: { ...props, children: { description: "What it holds.", type: { kind: "children" } } } }), /buttonsOnly lists some of its slots/],
    [part({ slots: ["options"], showsOnly: ["options"], buttonsOnly: ["options"], props: { ...props, children: { description: "What it holds.", type: { kind: "children" } } } }), /showsOnly or buttonsOnly, not both/],
    [part({ oneContent: true }), /oneContent is for a part with slots/],
    [part({ contentOnly: "Reaction", props: { ...props, children: { description: "What it holds.", type: { kind: "children" } } } }), /contentOnly is the name of a screen part/],
    [part({ contentOnly: "Screen.Reaction" }), /contentOnly is the name of a screen part, .*, and it has a children prop/],
    [part({ contentOnly: "Screen.Reactoin", props: { ...props, children: { description: "What it holds.", type: { kind: "children" } } } }), /contentOnly is the name of a screen part/],
    [part({ oneContent: "yes" }), /oneContent is true or false/],
    [part({ alsoSpoken: ["name"] }), /alsoSpoken lists string props/],
    [part({ colors: ["options"] }), /colors lists string props/],
    [part({ colors: ["name"] }), /colors lists string props/],
    [part({ namedBy: undefined, events: undefined, slots: ["name"], colors: ["name"], props: { ...props, children: { description: "What it holds.", type: { kind: "children" } } } }), /colors lists string props/],
    [part({ namedBy: undefined, events: undefined, covers: true }), /covers the screen, so namedBy/],
    ...["disabled", "exact"].flatMap((key) => [{ kind: "boolean", default: true }, { kind: "string" }].map((type): [unknown, RegExp] => [part({ props: { ...props, [key]: { description: "A flag.", type } } }), new RegExp(`prop ${key} is a boolean that is false`)])),
    [part({ events: { change: { description: "Turned.", value: { edit: { description: "No number.", type: "boolean" } } } } }), /change's edit is a number/],
    [part({ events: { pick: { description: "It stopped.", values: {} } } }), /event pick has no values/],
    [part({ events: { constructor: { description: "It stopped." } } }), /event constructor starts with/],
    [part(event({ constructor: { description: "Where.", type: "string" } })), /pick's constructor starts with/],
    [part(event({ Option: { description: "Where.", type: "string" } })), /pick's Option starts with/],
    [part(event({ option: { type: "string" } })), /pick's option is \{ description/],
    [part(event({ option: { description: "Where.", type: "string", name: "options" } })), /pick's option has no name;/],
    [part(event({ option: { description: "Where.", type: "strings", names: "options", all: "yes" } })), /can say all only/],
    [part(event({ option: { description: "Where.", type: "strings", all: true } })), /can say all only/],
    [part({ namedBy: "options" }), /namedBy is one of its string props/],
    [part({ namedBy: undefined }), /which prop a screen reader speaks/],
    [part({ events: [] }), /events is an object/],
    [part({ events: { Pick: { description: "It stopped." } } }), /event Pick starts with/],
    [part({ events: { pick: {} } }), /event pick is \{ description/],
    [part(event({})), /leave it out/],
    [part(event({ option: { description: "Where.", type: "object" } })), /its type is string/],
    [part(event({ option: { description: "Where.", type: "string", names: "name" } })), /names children or one of its strings props/],
    [part(event({ option: { description: "Where.", type: "string", names: "children" } })), /names children or one of its strings props/],
    [part(event({ option: { description: "Where.", type: "number", names: "options" } })), /is text or a list of text/],
    [part(event({ option: { description: "Where.", type: "string", names: "options", all: true } })), /can say all only/],
  ];
  for (const [parts, message] of wrong) {
    assert.match(screenPartProblems(parts).join(" "), message);
    assert.throws(() => screenCatalog(parts as Record<string, ScreenPart>), message);
  }
});

test("an event's check answers whatever a kit hands it, and never throws", () => {
  const catalog = screenCatalog(cases.parts);
  const home = cases.screens["home"]!;
  const press = { id: "send", event: "press" };
  let deep: object = {};
  for (let i = 0; i < 20_000; i++) deep = { id: "d", component: "Stack", props: {}, children: [deep] };
  assert.equal(screenTreeProblems(catalog, deep).length, 1);
  for (const bad of [null, undefined, 5, "home", {}, { id: "home", props: null }, deep] as never[]) {
    assert.equal(screenEventProblems(catalog, bad, press, home).length, 1);
    assert.equal(screenEventProblems(catalog, home, press, bad).length, 1);
  }
  // A child nobody can read is passed over, and a part this catalog lacks takes no events.
  const odd = { ...home, children: [null, { id: "x", component: "App.Gone", props: {}, children: [] }, ...home.children] } as never;
  assert.deepEqual(screenEventProblems(catalog, odd, press, odd), []);
  const list = { id: "l", component: "App.List", props: { name: "Shopping" }, children: [null, { id: "milk", component: "App.Row", props: {}, children: [] }] } as never;
  assert.deepEqual(screenEventProblems(catalog, list, { id: "l", event: "reorder", value: { order: ["milk"], id: "milk" } }, list), []);
  assert.deepEqual(screenEventProblems(catalog, odd, { id: "x", event: "press" }, odd)[0]?.path, "/event");
  assert.equal(screenEventProblems(catalog, home, { id: "note", event: "change", value: { text: "", edit: Infinity } }, home)[0]?.path, "/value/edit");
});

test("nobody can add a part to a catalog once it's made", () => {
  assert.throws(() => Object.assign(screenCatalog().components, cases.parts), TypeError);
});

test("a component's spec says what each event sends", () => {
  const spec = (value: unknown) => ({ ...button, events: [{ name: "press", description: "Pressed.", value }] });
  assert.ok(validate(spec({ order: { type: "strings", description: "The new order." } })), JSON.stringify(validate.errors));
  for (const wrong of [{}, { order: { type: "object", description: "The new order." } }, { order: { type: "strings" } }, { Order: { type: "strings", description: "The new order." } }]) assert.ok(!validate(spec(wrong)), JSON.stringify(wrong));
});

test("every symbol a tab or a button can name has one on all four platforms", async () => {
  const page = await readFile(new URL("../standard/hx/icons.md", import.meta.url), "utf8");
  const icon = SCREEN_COMPONENTS["Screen.Tab"]!.props.icon!.type;
  assert.ok(icon.kind === "enum");
  const rows = page.split("\n").filter((l) => l.startsWith("| `") && !l.startsWith("| `icon`")).map((l) => l.split("|").slice(1, -1).map((c) => c.trim()));
  const names = rows.map((r) => r[0]!.replaceAll("`", ""));
  assert.deepEqual(names, BUTTON_ICONS);
  assert.deepEqual(names.slice(0, icon.values.length), icon.values);
  for (const r of rows) assert.ok(r.length === 6 && r.every((c) => c !== "" && c !== "``"), r.join(" | "));
});
