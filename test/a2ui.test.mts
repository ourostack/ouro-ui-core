import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import {
  actionMessage,
  applyMessages,
  COMPONENTS,
  functionCallProblem,
  HX_CATALOG_ID,
  loadCatalog,
  localComponentProblems,
  MAX_DEPTH,
  MAX_NESTING,
  MAX_NODES,
  MAX_SIZE,
  MCP_APP_MIME,
  mcpAppResource,
  mcpAppToolMeta,
  mcpAppToolResult,
  resolveMessages,
  resolveSurface,
  validateMessages,
  type Json,
  type Obj,
  type Resolved,
} from "../src/a2ui.mts";
import { catalog, main, renderCatalog } from "../src/a2ui-catalog.mts";
import { ACTIONS_VERSION, defineAction, defineActions, field } from "../src/actions.mts";
import { validateTree } from "../src/composed.mts";
import recipe from "./fixtures/a2ui/recipe.actions.mts";

const root = new URL("../", import.meta.url);
const read = async (p: string) => readFile(new URL(p, root), "utf8");
const hx = JSON.parse(await read("standard/hx/a2ui/catalog.json"));
const app = JSON.parse(await read("standard/hx/a2ui/conformance/recipe.catalog.json"));
const caseNames = (await readdir(new URL("standard/hx/a2ui/conformance/cases/", root))).filter((f) => f.endsWith(".json")).sort();
const cases = await Promise.all(caseNames.map(async (n) => ({ name: n, ...JSON.parse(await read(`standard/hx/a2ui/conformance/cases/${n}`)) })));
const catalogs: Record<string, unknown> = { "catalog.json": hx, "recipe.catalog.json": app };
const create = (components: unknown[], dataModel: unknown = {}) => [{ version: "1.0", createSurface: { surfaceId: "s", catalogId: app.catalogId, dataModel, components } }];

test("the committed catalogs are what the generator writes", async () => {
  assert.equal(await read("standard/hx/a2ui/catalog.json"), renderCatalog());
  assert.equal(await read("standard/hx/a2ui/conformance/recipe.catalog.json"), renderCatalog(recipe));
});

test("HX's catalog has HX's components and no button; an app's adds ActionButton naming exactly its actions", () => {
  assert.equal(hx.catalogId, HX_CATALOG_ID);
  assert.deepEqual(Object.keys(hx.components), Object.keys(COMPONENTS));
  assert.equal(hx.components.ActionButton, undefined);
  assert.deepEqual(app.components.ActionButton.properties.action.enum, recipe.actions.map((a) => a.id));
  assert.deepEqual(hx.functions, {}, "no function an agent could call");
  const consent = Object.fromEntries(Object.entries(loadCatalog(app).actions).map(([id, a]) => [id, [a.consent, a.press]]));
  assert.deepEqual(consent, { get_recipe: ["read", "run"], add_recipe_to_shopping_list: ["write", "run"], share_recipe: ["consequential", "confirm"], order_ingredients: ["person-only", "handoff"] });
  assert.equal(catalog(recipe, { catalogId: "https://spoonjoy.app/a2ui/v1" }).catalogId, "https://spoonjoy.app/a2ui/v1");
});

test("A2UI's own schemas: both catalogs are valid catalogs, and every case's messages are valid A2UI", async () => {
  const spec = "test/fixtures/a2ui/spec/";
  const hashes: Record<string, string> = {
    "agent_to_renderer.json": "2f575f783fdda0e4d175fe5d331661655e4a4901613262322792dae7e823761d",
    "catalog_definition.json": "836a48b2deb7ae76c3b68cb4e79c2faa24cba36d4d5396474894796797364d44",
    "common_types.json": "c4e78305be1de73eecb37f8179ba169730250611703683af291b18135a6430dc",
  };
  const schemas: Record<string, { $id: string }> = {};
  for (const [file, sha] of Object.entries(hashes)) {
    const text = await read(spec + file);
    assert.equal(createHash("sha256").update(text).digest("hex"), sha, `${file} is A2UI's file at the pinned commit (SOURCE.md)`);
    schemas[file] = JSON.parse(text);
  }
  for (const [name, cat] of Object.entries(catalogs)) {
    const ajv = new Ajv2020({ strict: false, allErrors: true, discriminator: true });
    ajv.addSchema(schemas["common_types.json"]!);
    const ok = ajv.validate(schemas["catalog_definition.json"]!, cat);
    assert.ok(ok, `${name} is an A2UI v1.0 catalog: ${ajv.errorsText()}`);
    // The envelope refers to catalog.json beside it; that is our catalog.
    const envelope = new Ajv2020({ strict: false, allErrors: true, discriminator: true });
    envelope.addSchema(schemas["common_types.json"]!);
    envelope.addSchema({ ...(cat as object), $id: "https://a2ui.org/specification/v1_0/catalog.json" });
    const validate = envelope.compile(schemas["agent_to_renderer.json"]!);
    for (const c of cases.filter((c) => c.catalog === name && !c.name.startsWith("invalid-"))) {
      c.messages.forEach((m: unknown, i: number) => assert.ok(validate(m), `${c.name} message ${i} is valid A2UI with ${name}: ${envelope.errorsText(validate.errors)}`));
    }
  }
});

test("every conformance case resolves to its expect", () => {
  assert.ok(cases.length >= 9);
  for (const c of cases) assert.deepEqual(resolveMessages(catalogs[c.catalog], c.messages), c.expect, c.name);
});

test("the validator takes a component, action or input name from the catalog only when the catalog itself has it (ouro-ui-core#91)", () => {
  for (const name of ["constructor", "toString"]) {
    assert.ok(validateMessages(app, create([{ id: "root", component: name }])).some((p) => p.message.includes("is not in this catalog")), `component ${name}`);
    assert.ok(validateMessages(app, create([{ id: "root", component: "ActionButton", action: name }])).some((p) => p.message.includes("not one of the app's actions")), `action ${name}`);
    assert.ok(validateMessages(app, create([{ id: "root", component: "ActionButton", action: "share_recipe", input: JSON.parse(`{"recipe":"r","with":"s@e.com",${JSON.stringify(name)}:true}`) }])).some((p) => p.message.includes(`share_recipe has no input ${name}`)), `input ${name}`);
  }
});

test("a required input named after an object's built-in counts as prepared only when the stream gives it (ouro-ui-core#90)", () => {
  for (const name of ["constructor", "toString", "valueOf"]) {
    const note = defineAction({ id: "share_note", consent: "write", label: "Share note", description: "Share a note.", agent: "Share one note with the person's team.", input: { [name]: field.string({ label: "Note", description: "The note's id." }) }, output: {}, cli: "note share" });
    const cat = JSON.parse(renderCatalog(defineActions("notes", [note], { tool: "notes" })));
    const button = (input: Obj) => [{ version: "1.0", createSurface: { surfaceId: "s", catalogId: cat.catalogId, components: [{ id: "root", component: "ActionButton", action: "share_note", input }] } }];
    assert.deepEqual(validateMessages(cat, button({})).map((p) => p.message), [`share_note needs ${name} (Note) prepared before the person can press it.`], name);
    assert.deepEqual(validateMessages(cat, button({ [name]: "n1" })), [], name);
  }
  // A key named __proto__ stays a field, even in a stream nobody validated, so validateTree sees it and refuses it.
  const stream = create([{ id: "root", component: "ActionButton", action: "share_recipe", input: JSON.parse('{"recipe":"r","with":"s@e.com","__proto__":{"everyone":true}}') }]);
  const tree = resolveSurface(app, applyMessages(stream).get("s")!)!;
  assert.equal(Object.getPrototypeOf(tree.props.input), Object.prototype);
  assert.ok(Object.hasOwn(tree.props.input as Obj, "__proto__"));
  assert.ok(validateTree(loadCatalog(app), tree).some((p) => p.message.includes("share_recipe has no input __proto__")));
});

test("a stream too deep, too wide or too big to draw is refused, never a crash (ouro-ui-core#100)", () => {
  const cards = (count: number, children: (i: number) => string[]) => create(Array.from({ length: count }, (_, i) => ({ id: i === 0 ? "root" : `c${i}`, component: "Card", children: children(i) })));
  const chain = (count: number) => cards(count, (i) => (i === count - 1 ? [] : [`c${i + 1}`]));
  const refused = (message: string) => [{ code: "VALIDATION_FAILED", surfaceId: "s", path: "", message }];
  const tooMany = refused(`Surface s resolves to more than ${MAX_NODES} components; show fewer, or fewer list items.`);
  const tooMuch = refused(`Surface s resolves to more than ${MAX_SIZE} characters of data; show less of it, or fewer list items.`);
  assert.deepEqual([MAX_DEPTH, MAX_NODES, MAX_SIZE], [24, 5000, 1_000_000], "the limits Windows and Android refuse past");

  // The issue's three streams. A chain of 20,000 components, each naming the next as its only child:
  const deep = chain(20000);
  assert.deepEqual(validateMessages(app, deep), [{ code: "VALIDATION_FAILED", surfaceId: "s", path: "/0/createSurface/components/24", message: "The tree is more than 24 components deep at c24; nest less." }]);
  assert.ok("problems" in resolveMessages(app, deep));
  assert.deepEqual(validateMessages(app, chain(24)), [], "24 deep is the limit");
  // 20 components, each naming the next twice, which resolve to a million nodes:
  const wide = cards(20, (i) => (i === 19 ? [] : [`c${i + 1}`, `c${i + 1}`]));
  assert.deepEqual(validateMessages(app, wide), tooMany);
  assert.deepEqual(resolveMessages(app, wide), { problems: tooMany });
  // A template over 2,000 rows, each a List of the same 1,000 items: 2,001 nodes, but two million values copied.
  const big = create([{ id: "root", component: "Stack", children: { componentId: "row", path: "/rows" } }, { id: "row", component: "List", items: { "@path": "/big" } }], { rows: Array.from({ length: 2000 }, (_, i) => i), big: Array(1000).fill("item") });
  assert.deepEqual(validateMessages(app, big), tooMuch);

  // Exactly at each limit draws; one past it doesn't.
  const rows = (count: number) => create([{ id: "root", component: "Stack", children: { componentId: "row", path: "/rows" } }, { id: "row", component: "Text", text: "x" }], { rows: Array(count).fill(0) });
  assert.deepEqual(validateMessages(app, rows(MAX_NODES - 1)), [], "the root and 4,999 rows");
  assert.deepEqual(validateMessages(app, rows(MAX_NODES)), tooMany);
  // A value costs one, a text one more per character, a list one more per item, and an object one more per key and
  // per character of the key; each item and each key's value then costs its own. The pad Text costs one more than its
  // length, so the surface is exactly at the limit when the pad is MAX_SIZE - 1 - cost long.
  const shows = (value: Json, pad: number) => create([{ id: "root", component: "Card", children: ["pad", "v"] }, { id: "pad", component: "Text", text: "x".repeat(pad) }, { id: "v", component: "Text", text: { "@path": "/v" } }], { v: value });
  for (const [value, cost] of [["", 1], [null, 1], [[], 1], [{}, 1], ["ab", 3], [["ab", 7], 7], [{ k: ["ab"] }, 8], [{ "": null }, 3]] as [Json, number][]) {
    assert.deepEqual(validateMessages(app, shows(value, MAX_SIZE - 1 - cost)), [], `${JSON.stringify(value)} costs ${cost}`);
    assert.deepEqual(validateMessages(app, shows(value, MAX_SIZE - cost)), tooMuch, `${JSON.stringify(value)} costs ${cost}`);
  }
  // A button's input read from the data once the tree is whole costs what it copies too.
  const press = create([{ id: "root", component: "ActionButton", action: "share_recipe", input: { recipe: { "@path": "/r" }, with: "sam@example.com" } }], { r: "x".repeat(MAX_SIZE) });
  assert.deepEqual(validateMessages(app, press), tooMuch);

  // resolveSurface stops at the same node and size limits, so a caller that skips the validator can't exhaust memory.
  assert.throws(() => resolveSurface(app, applyMessages(wide).get("s")!), { message: `A surface resolves to more than ${MAX_NODES} components; show fewer, or fewer list items.` });
  assert.throws(() => resolveSurface(app, applyMessages(big).get("s")!), { message: `A surface resolves to more than ${MAX_SIZE} characters of data; show less of it, or fewer list items.` });
});

test("a child two components share counts as deep as it resolves, so no stream resolves more than 24 deep (ouro-ui-core#204)", () => {
  const depthOf = (n: Resolved): number => 1 + Math.max(0, ...n.children.map(depthOf));
  // The issue's stream: root holds 20 chains of 22 Cards, and each chain ends in the first Card of the chain before it.
  // The walk from root meets every Card within 24 levels; the first chain then resolves again under the second.
  const components: Record<string, unknown>[] = [];
  const rootKids: string[] = [];
  for (let k = 0; k < 20; k++) {
    const len = k === 0 ? 23 : 22;
    for (let j = 0; j < len; j++) components.push({ id: `k${k}_${j}`, component: "Card", children: j < len - 1 ? [`k${k}_${j + 1}`] : k === 0 ? [] : [`k${k - 1}_0`] });
    rootKids.push(`k${k}_0`);
  }
  const chains = create([{ id: "root", component: "Card", children: rootKids }, ...components]);
  const atK01 = [{ code: "VALIDATION_FAILED", surfaceId: "s", path: "/0/createSurface/components/2", message: "The tree is more than 24 components deep at k0_1; nest less." }];
  assert.deepEqual(validateMessages(app, chains), atK01, "under k1_21 > k0_0, k0_1 resolves 25 deep");
  assert.deepEqual(resolveMessages(app, chains), { problems: atK01 });
  assert.throws(() => resolveSurface(app, applyMessages(chains).get("s")!), { message: atK01[0]!.message });

  // The smallest such stream: root holds c1, the first of a chain of Cards, and d, whose only child is c1 too.
  const shared = (count: number) => create([{ id: "root", component: "Card", children: ["c1", "d"] }, ...Array.from({ length: count }, (_, i) => ({ id: `c${i + 1}`, component: "Card", children: i + 1 < count ? [`c${i + 2}`] : [] })), { id: "d", component: "Card", children: ["c1"] }]);
  const exact = resolveMessages(app, shared(22)) as { surfaces: Record<string, Resolved> };
  assert.equal(depthOf(exact.surfaces.s!), MAX_DEPTH, "under d, c22 resolves exactly 24 deep");
  assert.deepEqual(validateMessages(app, shared(23)), [{ code: "VALIDATION_FAILED", surfaceId: "s", path: "/0/createSurface/components/23", message: "The tree is more than 24 components deep at c23; nest less." }]);

  // resolveSurface counts it too, so a loop nobody validated stops at the limit instead of exhausting the stack.
  const loop = create([{ id: "root", component: "Card", children: ["a"] }, { id: "a", component: "Card", children: ["root"] }]);
  assert.throws(() => resolveSurface(app, applyMessages(loop).get("s")!), { message: "The tree is more than 24 components deep at root; nest less." });
});

test("a stream nested more than 256 lists and objects deep is refused, never a RangeError (ouro-ui-core#205)", () => {
  const nested = (n: number): Json => JSON.parse("[".repeat(n) + "]".repeat(n));
  const tooNested = (path: string, surfaceId?: string) => [{ code: "VALIDATION_FAILED", ...(surfaceId ? { surfaceId } : {}), path, message: "This value is more than 256 lists and objects deep; nest less." }];
  const tooLong = (path: string) => [{ code: "VALIDATION_FAILED", surfaceId: "s", path, message: "This pointer goes more than 256 lists and objects deep; nest less." }];
  assert.equal(MAX_NESTING, 256);
  // The issue's stream: a component's @metadata nested n lists deep. The stream's list is one deep and the component
  // five, so @metadata's outermost list is six deep and its 251st list inside that is the 257th.
  const metadata = (n: number) => create([{ id: "root", component: "Text", text: "hi", "@metadata": nested(n) }]);
  assert.deepEqual(validateMessages(app, metadata(251)), [], "256 deep is the limit");
  for (const n of [252, 1000, 5000, 20000]) {
    assert.deepEqual(validateMessages(app, metadata(n)), tooNested(`/0/createSurface/components/0/@metadata${"/0".repeat(251)}`), `${n} deep`);
    assert.ok("problems" in resolveMessages(app, metadata(n)));
  }

  // A pointer puts the value it writes one level deeper per segment, so a long one nests the data model as deep as a
  // nested value would, with the stream itself shallow.
  const write = (path: string, value: Json) => [...create([{ id: "root", component: "Text", text: "hi" }]), { version: "1.0", updateDataModel: { surfaceId: "s", path, value } }];
  const pointer = (segments: number) => "/a".repeat(segments);
  assert.deepEqual(validateMessages(app, write(pointer(256), 1)), [], "a value 256 deep is the limit");
  assert.deepEqual(validateMessages(app, write(pointer(256), null)), [], "null deletes, and deletes nothing deeper");
  assert.deepEqual(validateMessages(app, write(pointer(257), 1)), tooLong("/1/updateDataModel/path"));
  assert.deepEqual(validateMessages(app, write(pointer(257), null)), tooLong("/1/updateDataModel/path"), "setPointer makes each object on the way, even to delete");
  assert.deepEqual(validateMessages(app, write(pointer(256), [])), tooNested("/1/updateDataModel/value", "s"));
  assert.deepEqual(validateMessages(app, write(pointer(250), nested(7))), tooNested(`/1/updateDataModel/value${"/0".repeat(6)}`, "s"));
  // Before this limit, a second write cloned the 3,000-deep data model the first had left, and threw.
  const twice = [...write(pointer(3000), 1), { version: "1.0", updateDataModel: { surfaceId: "s", path: "/b", value: 1 } }];
  assert.deepEqual(validateMessages(app, twice), tooLong("/1/updateDataModel/path"));
  // A field writes the person's answer at its value, so its pointer is held to the same depth.
  const field = (segments: number) => create([{ id: "root", component: "TextField", label: "Note", value: { "@path": pointer(segments) } }]);
  assert.deepEqual(validateMessages(app, field(256)), []);
  assert.deepEqual(validateMessages(app, field(257)), tooLong("/0/createSurface/components/0/value"));
});

test("a stream can't write to an object's prototype through updateDataModel, and a catalog can't name a built-in as a component (ouro-ui-core#91)", () => {
  const stream = [...create([{ id: "root", component: "Text", text: "hi" }]), { version: "1.0", updateDataModel: { surfaceId: "s", path: "/__proto__/polluted", value: "yes" } }];
  assert.ok(validateMessages(app, stream).some((p) => p.path.endsWith("/updateDataModel/path")));
  applyMessages(stream);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.throws(() => loadCatalog({ catalogId: "x", components: { Text: {}, toString: {} } }), /component toString is not Ouro HX's/);
  for (const pointer of ["/__proto__/x", "constructor", "items/__proto__"]) {
    const bound = create([{ id: "root", component: "Card", children: ["f", "b"] }, { id: "f", component: "Text", text: { "@path": pointer } }, { id: "b", component: "ActionButton", action: "share_recipe", input: { recipe: { "@path": pointer }, with: "s@e.com" } }]);
    assert.ok(validateMessages(app, bound).filter((p) => p.message.includes("never through __proto__")).length >= 2, pointer);
  }
  const template = create([{ id: "root", component: "Stack", children: { componentId: "t", path: "/__proto__" } }, { id: "t", component: "Text", text: "x" }]);
  assert.ok(validateMessages(app, template).some((p) => p.message.includes("never through __proto__")));
});

test("an agent can't press a button through the screen", () => {
  const cat = loadCatalog(app);
  assert.match(functionCallProblem(cat, "share_recipe").message, /through their own tool \(MCP share_recipe\)/);
  const person = functionCallProblem(cat, "order_ingredients");
  assert.equal(person.refusal?.state, "refused");
  assert.equal(person.refusal?.error.code, "person-only");
  assert.match(functionCallProblem(cat, "openUrl").message, /no functions an agent may call, so openUrl is not one/);
});

test("the validator: person-only input is the typed refusal, and required input is prepared", () => {
  const order = validateMessages(app, create([{ id: "root", component: "ActionButton", action: "order_ingredients", input: { recipe: "r1" } }]));
  assert.equal(order.length, 1);
  assert.equal(order[0]!.refusal?.error.code, "person-only");
  assert.deepEqual(validateMessages(app, create([{ id: "root", component: "ActionButton", action: "order_ingredients", input: {} }])), []);
  const shop = validateMessages(app, create([{ id: "root", component: "ActionButton", action: "add_recipe_to_shopping_list" }]));
  assert.match(shop[0]!.message, /needs recipe \(Recipe\) prepared/);
  assert.match(validateMessages(app, create([{ id: "root", component: "ActionButton", action: "pay" }]))[0]!.message, /not one of the app's actions/);
  assert.match(validateMessages(app, create([{ id: "root", component: "ActionButton", action: "share_recipe", input: { recipe: "r", with: "a@b.c", label: "Add to list" } }]))[0]!.message, /has no input label/);
});

test("the validator: envelope, surfaces, the tree", () => {
  const ok = create([{ id: "root", component: "Text", text: "Hi" }]);
  assert.deepEqual(validateMessages(app, ok), []);
  assert.match(validateMessages(app, [{ version: "0.9", createSurface: {} }])[0]!.message, /"version": "1.0"/);
  assert.match(validateMessages(app, [{ version: "1.0", updateComponents: { surfaceId: "x", components: [] } }])[0]!.message, /Create surface x/);
  assert.equal(validateMessages(app, [...ok, ...ok])[0]!.code, "INTEGRITY_ERROR");
  assert.match(validateMessages(app, create([{ id: "a", component: "Text", text: "Hi" }]))[0]!.message, /id root/);
  const loop = validateMessages(app, create([{ id: "root", component: "Card", children: ["a"] }, { id: "a", component: "Card", children: ["root"] }]));
  assert.ok(loop.some((p) => /root can't be a child/.test(p.message)));
  const loop2 = validateMessages(app, create([{ id: "root", component: "Card", children: ["a"] }, { id: "a", component: "Card", children: ["b"] }, { id: "b", component: "Card", children: ["a"] }]));
  assert.ok(loop2.some((p) => /loops: root > a > b > a/.test(p.message)));
  assert.match(validateMessages(app, [{ version: "1.0", createSurface: { surfaceId: "s", catalogId: "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json" } }])[0]!.message, /catalogId is/);
  assert.match(validateMessages(app, create([{ id: "root", component: "Image", url: "https://x/y.jpg" }]))[0]!.message, /needs description/);
});

test("the action message a pressed button sends: the action's id, the input, and that the person pressed it", () => {
  const tree = (resolveMessages(app, cases.find((c) => c.name === "action-buttons.json")!.messages) as { surfaces: Record<string, Resolved> }).surfaces.buttons!;
  const [open, shop, share, order] = tree.children as [Resolved, Resolved, Resolved, Resolved];
  const sent = actionMessage({ surfaceId: "buttons", sourceComponentId: "shop", button: shop, timestamp: "2026-11-13T12:00:00Z" });
  assert.deepEqual(sent, {
    version: "1.0",
    action: {
      name: "add_recipe_to_shopping_list",
      surfaceId: "buttons",
      sourceComponentId: "shop",
      timestamp: "2026-11-13T12:00:00Z",
      userMessage: "Add ingredients to list",
      context: { recipe: "rcp_123", servings: 4 },
      metadata: { extensions: { bot_ouroboros_action: { consent: "write", by: "person" } } },
    },
  });
  assert.equal((actionMessage({ surfaceId: "b", sourceComponentId: "open", button: open, timestamp: "t" }).action as { name: string }).name, "get_recipe");
  assert.throws(() => actionMessage({ surfaceId: "b", sourceComponentId: "share", button: share, timestamp: "t" }), /only after the person confirms/);
  const confirmed = actionMessage({ surfaceId: "b", sourceComponentId: "share", button: share, timestamp: "t", confirmed: true }) as { action: { metadata: unknown } };
  assert.deepEqual(confirmed.action.metadata, { extensions: { bot_ouroboros_action: { consent: "consequential", by: "person", confirmed: true } } });
  assert.throws(() => actionMessage({ surfaceId: "b", sourceComponentId: "order", button: order, timestamp: "t" }), /person-only/);
});

test("a pressed button's action message says how the press arrived, and every origin sends the same action and input", () => {
  const tree = (resolveMessages(app, cases.find((c) => c.name === "action-buttons.json")!.messages) as { surfaces: Record<string, Resolved> }).surfaces.buttons!;
  const [, shop, share] = tree.children as [Resolved, Resolved, Resolved];
  const sent = (["pointer", "keyboard", "assistive-technology"] as const).map((origin) => actionMessage({ surfaceId: "buttons", sourceComponentId: "shop", button: shop, timestamp: "t", origin }) as { action: Obj & { metadata: Obj } });
  const { metadata: _m, ...action } = sent[0]!.action;
  for (const m of sent) {
    const { metadata, ...rest } = m.action;
    assert.deepEqual(rest, action, "the same action, input and label from every origin");
    assert.deepEqual(Object.keys((metadata.extensions as Obj).bot_ouroboros_action as Obj), ["consent", "by", "origin"]);
  }
  assert.deepEqual(sent.map((m) => ((m.action.metadata.extensions as Obj).bot_ouroboros_action as Obj).origin), ["pointer", "keyboard", "assistive-technology"]);
  const confirmed = actionMessage({ surfaceId: "b", sourceComponentId: "share", button: share, timestamp: "t", confirmed: true, origin: "keyboard" }) as { action: { metadata: unknown } };
  assert.deepEqual(confirmed.action.metadata, { extensions: { bot_ouroboros_action: { consent: "consequential", by: "person", confirmed: true, origin: "keyboard" } } });
  assert.throws(() => actionMessage({ surfaceId: "b", sourceComponentId: "shop", button: shop, timestamp: "t", origin: "mouse" as never }), /origin "mouse" is not how a press arrives\. Fix: one of pointer, keyboard, assistive-technology, or leave it out\./);
});

test("data model writes follow JSON pointer, and null deletes", () => {
  const surfaces = applyMessages([
    { version: "1.0", createSurface: { surfaceId: "s", catalogId: hx.catalogId, dataModel: { a: { b: 1 }, list: [1, 2, 3] } } },
    { version: "1.0", updateDataModel: { surfaceId: "s", path: "/a/c~1d", value: "x" } },
    { version: "1.0", updateDataModel: { surfaceId: "s", path: "/list/1", value: null } },
    { version: "1.0", updateDataModel: { surfaceId: "s", path: "/new/deep", value: true } },
  ]);
  assert.deepEqual(surfaces.get("s")!.data, { a: { b: 1, "c/d": "x" }, list: [1, 3], new: { deep: true } });
  assert.equal(resolveSurface(hx, surfaces.get("s")!), null, "no root, nothing to show");
});

test("MCP Apps: the resource, the tool's link to it, and a result that carries the surface", () => {
  const r = mcpAppResource({ uri: "ui://kitchen/hx", name: "Kitchen", html: "<!doctype html>" });
  assert.equal(r.listing.mimeType, MCP_APP_MIME);
  assert.equal(MCP_APP_MIME, "text/html;profile=mcp-app");
  assert.equal(r.contents.text, "<!doctype html>");
  assert.throws(() => mcpAppResource({ uri: "https://x", name: "x", html: "" }), /ui:\/\//);
  assert.deepEqual(mcpAppToolMeta("ui://kitchen/hx"), { ui: { resourceUri: "ui://kitchen/hx" } });
  const messages = cases.find((c) => c.name === "action-buttons.json")!.messages;
  const result = mcpAppToolResult({ text: "Here is the recipe.", catalog: app, messages });
  assert.deepEqual(result.content, [{ type: "text", text: "Here is the recipe." }]);
  assert.equal(result.structuredContent.a2ui.catalogId, app.catalogId);
  assert.throws(() => mcpAppToolResult({ text: "x", catalog: app, messages: create([{ id: "root", component: "Button" }]) }), /don't validate/);
});

test("the command line writes, checks and validates", async () => {
  const out: string[] = [];
  const io = { out: (s: string) => void out.push(s), err: (s: string) => void out.push(s) };
  assert.equal(await main(["check", "test/fixtures/a2ui/recipe.actions.mts", "standard/hx/a2ui/conformance/recipe.catalog.json"], io), 0);
  assert.equal(await main(["check", "standard/hx/a2ui/conformance/recipe.catalog.json"], io), 1, "without the actions it is HX's catalog, which differs");
  assert.equal(await main(["validate", "standard/hx/a2ui/conformance/recipe.catalog.json", "standard/hx/a2ui/conformance/cases/invalid-free-button.json"], io), 1);
  assert.equal(await main(["nonsense"], io), 2);
  assert.match(out.join(""), /"code":"VALIDATION_FAILED"/);
});

test("catalog creates its destination's missing directories", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ouro-a2ui-folder-"));
  const target = join(dir, "nested", "a2ui", "catalog.json");
  const io = { out: (_s: string) => {}, err: (_s: string) => {} };
  try {
    assert.equal(await main(["catalog", target], io), 0);
    assert.equal(await main(["check", target], io), 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("check accepts a catalog an older ouro-a2ui stamped, and names a real drift at its own line (ouro-ui-core#209)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ouro-a2ui-catalog-"));
  const out: string[] = [];
  const err: string[] = [];
  const io = { out: (s: string) => void out.push(s), err: (s: string) => void err.push(s) };
  const older = (text: string) => text.replace(/"ouro-a2ui \d+\.\d+\.\d+"/, '"ouro-a2ui 1.4.0"');
  const actions = "test/fixtures/a2ui/recipe.actions.mts";
  const hxCatalog = join(dir, "catalog.json");
  const appCatalog = join(dir, "recipe.catalog.json");
  try {
    await writeFile(hxCatalog, older(renderCatalog()));
    await writeFile(appCatalog, older(renderCatalog(recipe)));
    assert.notEqual(await readFile(appCatalog, "utf8"), renderCatalog(recipe), "the catalog carries an older stamp");
    assert.equal(await main(["check", hxCatalog], io), 0, "updating the generator alone does not drift HX's catalog");
    assert.equal(await main(["check", actions, appCatalog], io), 0, "nor an app's");
    assert.deepEqual(err, []);
    assert.deepEqual(out.splice(0), [`ouro-a2ui-catalog: ${hxCatalog} matches Ouro HX.\n`, `ouro-a2ui-catalog: ${appCatalog} matches its actions and Ouro HX.\n`]);

    // Written before get_recipe was declared: it differs at line 12, its stamp, and first really differs at line 15.
    await writeFile(appCatalog, older(renderCatalog(defineActions(recipe.name, recipe.actions.slice(1), { tool: recipe.tool }))));
    assert.equal(await main(["check", actions, appCatalog], io), 1, "a catalog that lacks a declared action drifts");
    assert.deepEqual(err.splice(0), [
      `ouro-a2ui-catalog: ${appCatalog}:15: drifted from what catalog writes: expected ${JSON.stringify('          "get_recipe": {')}, found ${JSON.stringify('          "add_recipe_to_shopping_list": {')}. Fix: run catalog; never edit it by hand.\n`,
    ]);

    await writeFile(appCatalog, older(renderCatalog(recipe)).replace('"ouro-a2ui 1.4.0"', '"ouro-a2ui 1.4.0, edited"'));
    assert.equal(await main(["check", actions, appCatalog], io), 1, "a change beside the stamp still drifts");
    assert.deepEqual(err.splice(0), [
      `ouro-a2ui-catalog: ${appCatalog}:12: drifted from what catalog writes: expected ${JSON.stringify(`        "generator": "ouro-a2ui ${ACTIONS_VERSION}",`)}, found ${JSON.stringify('        "generator": "ouro-a2ui 1.4.0, edited",')}. Fix: run catalog; never edit it by hand.\n`,
    ]);

    assert.equal(await main(["check", actions, join(dir, "missing.json")], io), 1);
    assert.deepEqual(err.splice(0), [`ouro-a2ui-catalog: ${join(dir, "missing.json")} is missing. Fix: run catalog; never edit it by hand.\n`]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("an empty relative path in a template is the item itself, as A2UI's collection scope appends it", () => {
  const out = resolveMessages(JSON.parse(renderCatalog()), [
    { version: "1.0", createSurface: { surfaceId: "s", catalogId: HX_CATALOG_ID, dataModel: { tags: ["Vegetarian", "One pan"] }, components: [
      { id: "root", component: "Stack", children: { componentId: "tag", path: "/tags" } },
      { id: "tag", component: "Badge", text: { "@path": "" } },
    ] } },
  ]);
  assert.ok("surfaces" in out);
  assert.deepEqual(out.surfaces.s!.children.map((c) => c.props.text), ["Vegetarian", "One pan"]);
});

test("a protocol-only field is the app's to add, so a composed button's input never offers it", () => {
  const add = (catalog(recipe).metadata as { extensions: { bot_ouroboros_hx: { actions: Record<string, { input: Record<string, unknown> }> } } }).extensions.bot_ouroboros_hx.actions.add_recipe_to_shopping_list!;
  assert.deepEqual(Object.keys(add.input), ["recipe", "servings"]);
});

test("each resolved node carries its component id, for the action message's sourceComponentId", () => {
  const c = JSON.parse(readFileSync(new URL("standard/hx/a2ui/conformance/cases/action-buttons.json", root), "utf8"));
  const out = resolveMessages(JSON.parse(renderCatalog(recipe)), c.messages);
  assert.ok("surfaces" in out);
  assert.deepEqual([out.surfaces.buttons!.id, ...out.surfaces.buttons!.children.map((n) => n.id)], ["root", "open", "shop", "share", "order"]);
});

const shareStream = (input: Record<string, unknown>, data: unknown = { recipe: { id: "rcp_lemon_orzo", title: "Lemon orzo" } }) =>
  create([{ id: "root", component: "ActionButton", action: "share_recipe", input }], data);
const confirmOf = (messages: unknown[], options?: Parameters<typeof resolveMessages>[2]) =>
  ((resolveMessages(app, messages, options) as { surfaces: Record<string, Resolved> }).surfaces.s!.props as { confirm: { fields: unknown[] } }).confirm.fields;

test("a confirm sheet shows the name a field's shownAs names, and keeps the id beside it", () => {
  assert.equal(loadCatalog(app).actions.share_recipe!.input.recipe!.shownAs, "recipeTitle");
  const input = { recipe: { "@path": "/recipe/id" }, recipeTitle: { "@path": "/recipe/title" }, with: "sam@example.com" };
  assert.deepEqual(confirmOf(shareStream(input)), [
    { label: "Recipe", value: "Lemon orzo", raw: "rcp_lemon_orzo" },
    { label: "Send to", value: "sam@example.com" },
  ]);
});

test("without a name, the confirm sheet shows the id as it did before, and an empty name is no name", () => {
  assert.deepEqual(confirmOf(shareStream({ recipe: { "@path": "/recipe/id" }, with: "sam@example.com" })), [
    { label: "Recipe", value: "rcp_lemon_orzo" },
    { label: "Send to", value: "sam@example.com" },
  ]);
  assert.deepEqual(confirmOf(shareStream({ recipe: { "@path": "/recipe/id" }, recipeTitle: "  ", with: "x@y.z" }))[0], { label: "Recipe", value: "rcp_lemon_orzo" });
});

test("the app's own resolver names an id from its own data, and wins over what the agent prepared", () => {
  const seen: unknown[] = [];
  const label = (c: { action: string; field: string; value: string; input: Record<string, unknown> }) => {
    seen.push([c.action, c.field, c.value]);
    return c.field === "recipe" ? "Lemon orzo (yours)" : undefined;
  };
  const input = { recipe: { "@path": "/recipe/id" }, recipeTitle: "Something else", with: "sam@example.com" };
  assert.deepEqual(confirmOf(shareStream(input), { label }), [
    { label: "Recipe", value: "Lemon orzo (yours)", raw: "rcp_lemon_orzo" },
    { label: "Send to", value: "sam@example.com" },
  ]);
  assert.deepEqual(seen, [["share_recipe", "recipe", "rcp_lemon_orzo"]], "only an id field, one with shownAs, is named; every other row shows what will be sent");
});

test("a run button has no confirm sheet, so nothing asks the resolver", () => {
  const stream = create([{ id: "root", component: "ActionButton", action: "get_recipe", input: { recipe: "rcp_1" } }]);
  const out = resolveMessages(app, stream, { label: () => { throw new Error("asked"); } }) as { surfaces: Record<string, Resolved> };
  assert.equal((out.surfaces.s!.props as { confirm?: unknown }).confirm, undefined);
});

const wine = { WineCard: { description: "A wine with its vintage.", props: { name: { description: "Its name.", type: { kind: "string" }, required: true }, tone: { description: "Its mood.", type: { kind: "enum", values: ["red", "white"], default: "red" } } } } };

test("an app's own components join its catalog, validate as HX's do, and a hand-edited catalog still can't widen HX's", () => {
  const own = JSON.parse(renderCatalog(recipe, { components: wine as never }));
  assert.ok(own.components.WineCard);
  assert.equal(loadCatalog(own).components.WineCard!.description, wine.WineCard.description);
  const messages = [{ version: "1.0", createSurface: { surfaceId: "s", catalogId: own.catalogId, components: [{ id: "root", component: "WineCard", name: "Syrah", tone: "white" }] } }];
  assert.deepEqual(validateMessages(own, messages), []);
  const bad = [{ ...messages[0]!, createSurface: { ...messages[0]!.createSurface, components: [{ id: "root", component: "WineCard", name: "Syrah", tone: "pink" }] } }];
  assert.ok(validateMessages(own, bad).length > 0);
  const resolved = resolveMessages(own, messages) as { surfaces: Record<string, Resolved | null> };
  assert.equal(resolved.surfaces.s!.component, "WineCard");
  const forged = structuredClone(own);
  forged.components.Evil = {};
  assert.throws(() => loadCatalog(forged), /component Evil is not Ouro HX's, and the catalog doesn't declare it/);
});

test("a local component can't take HX's name, hold an action, an input or a path, or lack a description", () => {
  assert.match(localComponentProblems({ Card: wine.WineCard }).join(), /Card is Ouro HX's/);
  assert.match(localComponentProblems({ ActionButton: wine.WineCard }).join(), /ActionButton is Ouro HX's/);
  assert.match(localComponentProblems({ wine: wine.WineCard }).join(), /starts with a capital/);
  const withKind = (kind: string) => ({ X: { description: "d", props: { p: { description: "d", type: { kind } } } } });
  for (const kind of ["action", "input", "path"]) assert.match(localComponentProblems(withKind(kind)).join(), new RegExp(`prop p is ${kind}`));
  assert.match(localComponentProblems({ X: { props: {} } }).join(), /is \{ description, props \}/);
  assert.match(localComponentProblems({ X: { description: "d", props: { p: { description: "d", type: { kind: "enum", values: ["a"], default: "b" } } } } }).join(), /enum with values and a default/);
  for (const key of ["constructor", "toString", "__proto__", "Name"]) assert.match(localComponentProblems({ X: { description: "d", props: JSON.parse(`{"${key}":{"description":"d","type":{"kind":"string"}}}`) } }).join(), /starts with a lower-case letter/);
  assert.throws(() => renderCatalog(recipe, { components: { Card: wine.WineCard } as never }), /Card is Ouro HX's/);
  assert.deepEqual(localComponentProblems(wine), []);
});
