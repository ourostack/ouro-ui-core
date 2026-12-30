import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { loadCatalog } from "../src/a2ui.mts";
import { actionButtonProps, applyTreeUpdate, COMPONENTS, localComponentProblems, MAX_NESTING, validateTree, VIEW_BUTTON, type Catalog, type ComposedNode, type Json, type Obj } from "../src/composed.mts";
import { Ajv2020 } from "ajv/dist/2020.js";
import { carryRun, compileFluid, FLUID_BACK, FLUID_MAX_STACK, runProblems, FLUID_MAX_BLOCKS, FLUID_MAX_BYTES, FLUID_MAX_DEPTH, FLUID_MAX_NODES, FLUID_ROOT, fluidCatalog, fluidReads, patchFluid, pressFluid, renderFluid, startRun, updateBetween, writeFluid, type CompiledFluid, type FluidPatch, type FluidProgram, type FluidRun } from "../src/fluid.mts";
import vm from "node:vm";
import { fluidSchema, fluidScript, paneSizes, readCases, replayCase, type FluidApi } from "../scripts/fluid-conformance.mts";

// Ouro Fluid (docs/decisions/2026-12-14-ouro-fluid.md): a surface's behaviour as data, lowered to the composed tree
// ahead of time or live, with the catalog's consent and the person's state kept.

const root = new URL("../", import.meta.url);
const appJson = JSON.parse(await readFile(new URL("standard/hx/a2ui/conformance/recipe.catalog.json", root), "utf8"));
const app = loadCatalog(appJson);
const cases = await readCases();
const schema = JSON.parse(await readFile(new URL("standard/hx/fluid/program.schema.json", root), "utf8"));
const cook = cases.find((c) => c.name === "cook-peek-resume.json")!.c;
const data = cook.data;
const program = cook.program as FluidProgram;

const lower = (p: unknown, cat: Catalog = app): CompiledFluid => {
  const r = compileFluid(cat, p);
  if ("problems" in r) throw new Error(JSON.stringify(r.problems));
  return r.fluid;
};
const show = (f: CompiledFluid, run: FluidRun, now: number, d: Json = data) => {
  const r = renderFluid(f, d, run, now);
  if ("problems" in r) throw new Error(JSON.stringify(r.problems));
  return r;
};
const press = (f: CompiledFluid, run: FluidRun, on: string, now: number, extra: { value?: string; from?: string; anchor?: string } = {}) => {
  const r = pressFluid(f, data, run, { on, ...extra }, now);
  if ("problems" in r) throw new Error(JSON.stringify(r.problems));
  return r;
};
const write = (f: CompiledFluid, run: FluidRun, pointer: string, value: Json): FluidRun => {
  const r = writeFluid(f, run, pointer, value);
  if ("problems" in r) throw new Error(JSON.stringify(r.problems));
  return r.run;
};
const nodes = (n: ComposedNode): ComposedNode[] => [n, ...n.children.flatMap(nodes)];
const words = (n: ComposedNode) => nodes(n).map((x) => x.props.text ?? x.props.label ?? x.props.title).filter((w): w is string => typeof w === "string");
const find = (n: ComposedNode, id: string) => nodes(n).find((x) => x.id === id);
const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;

test("every case replays to its expect, and each valid case's every tree passes validateTree", () => {
  assert.ok(cases.length >= 5);
  for (const { name, c, catalog } of cases) {
    assert.deepEqual(replayCase(catalog, c), c.expect, name);
    if (name.startsWith("invalid-")) continue;
    const cat = fluidCatalog(loadCatalog(catalog));
    for (const e of c.expect as { tree?: ComposedNode }[]) if (e.tree) assert.deepEqual(validateTree(cat, e.tree), [], name);
  }
});

test("peek and resume: the person returns to the same step, with the timer still running and focus on what opened the peek", () => {
  const f = lower(program);
  let run = startRun(f);
  run = press(f, run, "next", 1000).run;
  run = press(f, run, "next", 2000).run;
  run = press(f, run, "startTimer", 3000, { from: "start-timer" }).run;
  assert.deepEqual(run.values.timer, { endsAt: 603000 });
  const peek = press(f, run, "peekIngredients", 4000, { from: "peek-ingredients", anchor: "instruction" });
  assert.equal(peek.focus, "ingredients");
  run = write(f, peek.run, "/@/query", "thyme");
  assert.deepEqual(words(show(f, run, 5000).tree).filter((w) => w.includes(",")), ["Lemon thyme, 4 sprigs"]);
  const back = press(f, run, "back", 63000, { from: "back-to-step" });
  assert.deepEqual([back.focus, back.anchor], ["peek-ingredients", "instruction"]);
  const shown = show(f, back.run, 63000);
  assert.equal(find(shown.tree, "position")!.props.text, "Step 3 of 5");
  assert.equal(find(shown.tree, "timer")!.props.text, "9:00 left");
  assert.equal(shown.wakeAt, 64000);
  // The platform's own back leaves a peek exactly as a back step does.
  const platform = press(f, peek.run, FLUID_BACK, 64000);
  assert.deepEqual({ ...platform, run: platform.run.stack }, { ...press(f, peek.run, "back", 64000), run: press(f, peek.run, "back", 64000).run.stack });
  assert.deepEqual(press(f, startRun(f), FLUID_BACK, 1).run, startRun(f));
});

test("a view button never reaches the app, and an action button is exactly the catalog's", () => {
  const f = lower(program);
  let run = press(f, startRun(f), "pick", 1, { value: "Lemon" }).run;
  const tree = show(f, run, 1).tree;
  const add = find(tree, "add-to-list")!;
  assert.deepEqual(add.props, { ...actionButtonProps(fluidCatalog(app), "add_recipe_to_shopping_list", { recipe: "rcp_lemon_orzo", servings: 4 }), emphasis: "secondary" });
  const back = find(tree, "back-to-list")!;
  assert.equal(back.component, "ViewButton");
  assert.equal(back.props.action, undefined);
  // An app catalog can't take ViewButton's name, and HX's components don't hold it until Apple draws it.
  assert.match(localComponentProblems({ ViewButton: { description: "x", props: {} } })[0]!, /ViewButton is Ouro HX's/);
  assert.equal(Object.hasOwn(COMPONENTS, "ViewButton"), false);
  assert.deepEqual(fluidCatalog(app).components.ViewButton, VIEW_BUTTON);
  // A tree can't relabel a view button with words its label doesn't show.
  const relabeled = structuredClone(tree);
  find(relabeled, "back-to-list")!.props["@label"] = "Delete the recipe";
  assert.match(validateTree(fluidCatalog(app), relabeled)[0]!.message, /leaves out "Back to ingredients"/);
  run = press(f, run, "back", 2).run;
  assert.deepEqual(run.stack, [{ view: "cook" }]);
});

test("nothing a program can't do is skipped quietly", () => {
  const problems = (p: unknown, cat: Catalog = app) => {
    const r = compileFluid(cat, p);
    assert.ok("problems" in r, "lowers, but shouldn't");
    return r.problems.map((x) => x.path);
  };
  const one = (blocks: Json[], extra: Obj = {}) => ({ fluid: 1, start: "v", views: { v: blocks }, ...extra });
  assert.deepEqual(problems(one([{ chart: "/x" }])), ["/views/v/0"]);
  assert.deepEqual(problems(one([{ text: "a", size: 2 }])), ["/views/v/0/size"]);
  assert.deepEqual(problems(one([{ badge: "a", tone: "loud" }])), ["/views/v/0/tone"]);
  // A component the catalog lacks: nothing would draw it, so the program doesn't lower.
  const noCheckbox: Catalog = { ...app, components: Object.fromEntries(Object.entries(app.components).filter(([n]) => n !== "Checkbox")) };
  assert.deepEqual(problems(one([{ check: "Done", bind: "@done" }], { state: { done: { flag: false } } }), noCheckbox), ["/views/v/0/check"]);
  // An event, a write and a patch the program can't take are problems, not no-ops.
  const f = lower(program);
  assert.ok("problems" in pressFluid(f, data, startRun(f), { on: "shuffle" }, 1));
  assert.ok("problems" in writeFluid(f, startRun(f), "/@/nothing", "x"));
  assert.ok("problems" in writeFluid(f, startRun(f), "/@/query", 3 as unknown as Json));
  assert.ok("problems" in patchFluid(program, { blocks: { missing: { text: "x" } } }));
  assert.ok("problems" in renderFluid(f, data, startRun(f), 1.5));
  // A list too long to draw smoothly is a problem with its path, never a partial tree.
  const many = { list: Array.from({ length: FLUID_MAX_NODES + 1 }, (_, i) => ({ name: `Item ${i}` })) };
  const long = lower(one([{ for: "/list", each: [{ text: "{./name}" }] }]));
  const r = renderFluid(long, many, startRun(long), 1);
  assert.ok("problems" in r && /more than 2000 nodes/.test(r.problems[0]!.message));
  assert.match((compileFluid(app, one([{ text: "x".repeat(FLUID_MAX_BYTES) }])) as { problems: { message: string }[] }).problems[0]!.message, /at most 262144/);
});

test("a raw or malformed catalog gives a problem instead of throwing", () => {
  for (const cat of [appJson, null, {}, { catalogId: "x", components: {}, actions: null }]) {
    const result = compileFluid(cat as Catalog, program);
    assert.ok("problems" in result);
    assert.equal(result.problems[0]!.path, "/catalog");
    assert.match(result.problems[0]!.message, /loadCatalog/);
  }
  assert.ok("fluid" in compileFluid(loadCatalog(appJson), program));
});

test("the same program lowers ahead and live alike, and a novel edit lowered live keeps the person's state", () => {
  const ahead = lower(program);
  const live = lower(JSON.parse(JSON.stringify(program)));
  let run = startRun(ahead);
  for (const [on, at] of [["next", 1], ["next", 2], ["startTimer", 3]] as const) run = press(ahead, run, on, at).run;
  run = write(ahead, run, "/@/query", "lem");
  assert.deepEqual(show(live, run, 10).tree, show(ahead, run, 10).tree);
  // A novel interaction the program never had: favourites, picked from the step and listed beside it.
  const patch: FluidPatch = {
    state: { favourite: { text: null } },
    on: { favour: [{ set: "favourite", to: "$value" }] },
    blocks: {
      instruction: {
        column: [
          { text: "{/recipe/steps/@step/text}", id: "instruction-text" },
          { for: "/recipe/ingredients", where: { has: ["./uses", "@step.n"] }, key: "./name", id: "uses", each: [{ button: "Favourite {./name}", on: "favour", with: "./name", current: { eq: ["./name", "@favourite"] }, id: "favour" }] },
          { text: "Favourite: {@favourite}", when: "@favourite", id: "favourite" },
        ],
      },
    },
  };
  const patched = patchFluid(program, patch);
  assert.ok("program" in patched);
  const next = lower(patched.program);
  const carried = carryRun(next, run);
  assert.deepEqual(carried.values, { ...run.values, favourite: null });
  const before = show(next, carried, 20).tree;
  assert.equal(find(before, "position")!.props.text, "Step 3 of 5");
  assert.equal(find(before, "timer")!.props.text, "10:00 left");
  const favoured = press(next, carried, "favour", 21, { value: "Stock", from: "favour.Stock" }).run;
  const after = show(next, favoured, 21).tree;
  assert.equal(find(after, "favour.Stock")!.props.current, true);
  assert.equal(find(after, "favourite")!.props.text, "Favourite: Stock");
  // The ids of the blocks the patch kept are the ids they had, so a renderer keeps focus and what the person typed.
  for (const id of ["position", "timer", "controls", "next", "peek-ingredients"]) assert.ok(find(after, id), id);
});

test("a rearrangement nobody wrote before behaves the same: twenty orders of the cook view, one script", () => {
  let seed = 7;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const script: [string, number, { from?: string; anchor?: string; value?: string }][] = [["next", 1, {}], ["next", 2, {}], ["startTimer", 3, {}], ["peekIngredients", 4, { from: "peek-ingredients", anchor: "instruction" }], ["pick", 5, { value: "Stock" }], ["back", 6, {}], ["back", 7, {}]];
  const baseline = (() => {
    const f = lower(program);
    let run = startRun(f);
    for (const [on, at, extra] of script) run = press(f, run, on, at, extra).run;
    return { run, ids: nodes(show(f, run, 8).tree).map((n) => n.id).sort() };
  })();
  for (let i = 0; i < 20; i++) {
    const shuffled = structuredClone(program);
    for (const view of Object.values(shuffled.views)) view.sort(() => rand() - 0.5);
    const f = lower(shuffled);
    let run = startRun(f);
    for (const [on, at, extra] of script) run = press(f, run, on, at, extra).run;
    assert.deepEqual(run, baseline.run, `order ${i}`);
    assert.deepEqual(nodes(show(f, run, 8).tree).map((n) => n.id).filter((id) => !/^cook\.\d/.test(id)).sort(), baseline.ids.filter((id) => !/^cook\.\d/.test(id)), `order ${i}`);
  }
});

test("updateBetween gives the composed update that turns one render into the next, through a peek and a patch", () => {
  const cat = fluidCatalog(app);
  for (const { name, c } of cases.filter((x) => !x.name.startsWith("invalid-"))) {
    const steps = (c.expect as { tree?: ComposedNode; surface?: Obj }[]).filter((e) => e.tree);
    for (let i = 1; i < steps.length; i++) {
      const [a, b] = [steps[i - 1]!, steps[i]!];
      const prev = { ...(c.data as Obj), "@": a.surface! };
      const nextData = { ...(c.data as Obj), "@": b.surface! };
      const between = updateBetween(a.tree!, prev, b.tree!, nextData);
      assert.ok("update" in between, `${name} ${i}`);
      const update = between.update;
      const applied = applyTreeUpdate(cat, a.tree!, prev, update);
      assert.ok("tree" in applied, `${name} ${i}: ${JSON.stringify(applied)}`);
      assert.deepEqual(applied, { tree: b.tree, data: nextData }, `${name} ${i}`);
      assert.ok(bytes(update) <= bytes(b.tree) + bytes(nextData), `${name} ${i}`);
    }
  }
  assert.equal(FLUID_ROOT, "surface");
});

test("an authored patch stays the same size while the tree it changes grows: one pane locally, or every pane by one shared decision", () => {
  const { local, broad } = paneSizes();
  for (const rows of [local, broad]) {
    for (let i = 1; i < rows.length; i++) {
      assert.equal(rows[i]!.delta, rows[0]!.delta);
      assert.ok(rows[i]!.tree > rows[i - 1]!.tree * 1.8);
    }
    assert.ok(rows.at(-1)!.delta * 20 < rows.at(-1)!.tree);
  }
  // The local patch changes the one pane it names; the broad one visibly changes every pane, at 1 pane and at 32 alike.
  assert.deepEqual(local.map((r) => r.changed), local.map(() => 1));
  assert.deepEqual(broad.map((r) => r.changed), broad.map((r) => r.panes));
  // A broad program repeats one pane over its data, so it stays small as the board grows.
  assert.ok(broad.at(-1)!.program === broad[0]!.program);
});

test("the program schema admits every case's program, patch, run and press, refuses a block it lacks, and states core's limits", () => {
  const ajv = new Ajv2020({ strict: true, allErrors: true, allowUnionTypes: true });
  ajv.addKeyword("x-ouro-limits");
  ajv.addSchema(schema, "fluid");
  const ok = (def: string, v: unknown) => ajv.validate({ $ref: `fluid#/$defs/${def}` }, v);
  for (const { name, c } of cases) {
    assert.equal(ok("program", c.program), name !== "invalid-unsupported.json", `${name}: ${ajv.errorsText()}`);
    for (const e of c.script) {
      if (e.patch) assert.ok(ok("patch", e.patch), `${name}: ${ajv.errorsText()}`);
      if (e.press) assert.ok(ok("press", e.press), `${name}: ${ajv.errorsText()}`);
    }
    if (Array.isArray(c.expect)) for (const e of c.expect as { run: unknown }[]) assert.ok(ok("run", e.run), `${name}: ${ajv.errorsText()}`);
  }
  assert.ok(!ok("program", { ...program, views: { cook: [{ heading: "a", text: "b" }] } }));
  assert.deepEqual(schema["x-ouro-limits"], { maxBytes: FLUID_MAX_BYTES, maxDepth: FLUID_MAX_DEPTH, maxBlocks: FLUID_MAX_BLOCKS, maxNodes: FLUID_MAX_NODES, maxStack: FLUID_MAX_STACK, maxNesting: MAX_NESTING });
  assert.deepEqual(schema, fluidSchema());
});

test("a patch applies only to the revision it names, and a run is plain JSON that a host can keep", () => {
  const p = { ...program, rev: "r1" };
  assert.match(JSON.stringify(patchFluid(p, { rev: "r2", start: "ingredients" })), /patch the program as it is now/);
  const ok = patchFluid(p, { base: "r1", rev: "r2", start: "ingredients" });
  assert.ok("program" in ok && ok.program.rev === "r2" && ok.program.start === "ingredients");
  const f = lower(program);
  const run = press(f, press(f, press(f, startRun(f), "next", 1).run, "startTimer", 1).run, "peekIngredients", 2, { from: "peek-ingredients" }).run;
  assert.deepEqual(carryRun(f, JSON.parse(JSON.stringify(run))), run);
  // A run kept on one device resumes on another with the timer counting from the same end.
  assert.equal(find(show(f, carryRun(f, JSON.parse(JSON.stringify(run))), 2).tree, "find")?.props.label, "Find an ingredient");
});

test("a host part draws the app's own component, and a surface reads only through read actions the host runs", () => {
  const local = { AppTranscript: { description: "A transcript the host draws.", props: { title: { description: "Its title.", required: true, type: { kind: "string" as const } }, lines: { description: "Its lines.", type: { kind: "strings" as const } }, live: { description: "Whether it is still going.", type: { kind: "boolean" as const, default: false } } } } };
  const cat: Catalog = { ...app, components: { ...app.components, ...local } };
  const p = { fluid: 1, start: "v", state: { open: { flag: true } }, reads: { "/recipe": { action: "get_recipe", input: { recipe: "rcp_lemon_orzo" } } }, views: { v: [{ part: "AppTranscript", props: { title: "Notes on {/recipe/title}", lines: "/lines", live: "@open" }, id: "notes" }] } };
  const f = lower(p, cat);
  const tree = show(f, startRun(f), 1, { recipe: { title: "Lemon orzo" }, lines: ["One", "Two"] }).tree;
  assert.deepEqual(find(tree, "notes"), { id: "notes", component: "AppTranscript", props: { title: "Notes on Lemon orzo", lines: ["One", "Two"], live: true }, children: [] });
  assert.deepEqual(fluidReads(f, {}, startRun(f), 1), { reads: [{ path: "/recipe", action: "get_recipe", input: { recipe: "rcp_lemon_orzo" } }] });
  const refused = compileFluid(cat, { ...p, reads: { "/x": { action: "share_recipe" } } });
  assert.ok("problems" in refused && /a surface reads only by an action whose consent is read/.test(refused.problems[0]!.message));
  const hxPart = compileFluid(cat, { ...p, views: { v: [{ part: "Heading", props: { text: "x" } }] } });
  assert.ok("problems" in hxPart && /Ouro HX's are blocks of their own/.test(hxPart.problems[0]!.message));
});

test("fluid.mts declares no top-level name the composed module or its adapters declare, so an app can bundle them as one file", async () => {
  const declared = async (path: string) => new Set([...(await readFile(new URL(path, root), "utf8")).matchAll(/^(?:export\s+)?(?:const|let|function|interface|type|class|enum)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]!));
  const fluid = await declared("src/fluid.mts");
  for (const other of ["src/composed.mts", "src/mcp-app.mts", "src/a2ui.mts"]) assert.deepEqual([...(await declared(other))].filter((n) => fluid.has(n)), [], other);
});

// Regression tests for the independent review of 179d787: each failed on that commit, with the outcome its name says.

const once = (blocks: Json[], extra: Obj = {}) => ({ fluid: 1, start: "v", views: { v: blocks }, ...extra });
const problemsOf = (r: object) => ("problems" in r ? (r as { problems: { path: string; message: string }[] }).problems : []);

test("an action's or a read's input takes only its fields' kinds, and never an object holding @path, written or read", () => {
  const literal = compileFluid(app, once([{ action: "add_recipe_to_shopping_list", input: { recipe: { "@path": "/secret" }, servings: "four" } }]));
  assert.deepEqual(problemsOf(literal).map((p) => p.path), ["/views/v/0/input/recipe", "/views/v/0/input/servings"]);
  assert.match(problemsOf(literal)[0]!.message, /would read as a binding/);
  assert.match(problemsOf(literal)[1]!.message, /is a whole number, got "four"/);
  assert.match(problemsOf(compileFluid(app, once([{ text: "x" }], { reads: { "/r": { action: "get_recipe", input: { recipe: 7 } } } })))[0]!.message, /get_recipe's recipe is text, got 7/);
  // Read from data, a value is checked as the button renders, and the read as the host asks for it.
  const f = lower(once([{ action: "add_recipe_to_shopping_list", input: { recipe: "/id", servings: "/servings" } }], { reads: { "/r": { action: "get_recipe", input: { recipe: "/id" } } } }));
  assert.deepEqual(problemsOf(renderFluid(f, { id: { "@path": "/secret" }, servings: 2 }, startRun(f), 1)).map((p) => p.path), ["/views/v/0/input/recipe"]);
  assert.deepEqual(problemsOf(renderFluid(f, { id: "r", servings: 2.5 }, startRun(f), 1)).map((p) => p.path), ["/views/v/0/input/servings"]);
  assert.deepEqual(problemsOf(fluidReads(f, { id: { "@path": "/secret" } }, startRun(f), 1)).map((p) => p.path), ["/reads/~1r/input/recipe"]);
  // A reference that holds nothing leaves its field out, as before.
  const shown = renderFluid(f, { id: "r" }, startRun(f), 1);
  assert.ok("tree" in shown);
  assert.deepEqual(find(shown.tree, "v.0")!.props.input, { recipe: "r" });
});

test("a part's literal props are checked against its spec before it runs", () => {
  const local = { AppMeter: { description: "A meter.", props: { size: { description: "How big.", type: { kind: "enum" as const, values: ["small", "large"], default: "small" } }, rows: { description: "Its rows.", type: { kind: "terms" as const } }, level: { description: "Its level.", type: { kind: "level" as const, default: 2 } } } } };
  const cat: Catalog = { ...app, components: { ...app.components, ...local } };
  const r = compileFluid(cat, once([{ part: "AppMeter", props: { size: "huge", rows: [{ term: "a" }], level: 4 } }]));
  assert.deepEqual(problemsOf(r).map((p) => p.path), ["/views/v/0/props/size", "/views/v/0/props/rows", "/views/v/0/props/level"]);
  assert.ok("fluid" in compileFluid(cat, once([{ part: "AppMeter", props: { size: "large", rows: [{ term: "a", detail: "b" }], level: 3 } }])));
});

test("a for, a list or a choose over something that isn't a list is a problem, and over nothing yet is empty", () => {
  for (const block of [{ for: "/x", each: [{ text: "{.}" }] }, { list: "/x" }, { choose: "Pick", bind: "@pick", options: "/x" }] as Obj[]) {
    const f = lower(once([block], { state: { pick: { text: null } } }));
    const key = Object.keys(block)[0] === "choose" ? "options" : Object.keys(block)[0];
    assert.deepEqual(problemsOf(renderFluid(f, { x: { a: 1 } }, startRun(f), 1)).map((p) => p.path), [`/views/v/0/${key}`]);
    assert.ok("tree" in renderFluid(f, {}, startRun(f), 1));
  }
});

test("a press is all or nothing: seconds as text start a timer, and a step that can't do what it says refuses the whole press", () => {
  const f = lower(once([{ button: "Go", on: "go", with: "60" }], { state: { t: { timer: null }, i: { index: "/l" } }, on: { go: [{ start: "t", seconds: "$value" }], bad: [{ next: "i" }, { start: "t", seconds: "$value" }], jump: [{ set: "i", to: "$value" }] } }));
  assert.deepEqual(press(f, startRun(f), "go", 1000, { value: "60" }).run.values.t, { endsAt: 61000 });
  const bad = pressFluid(f, { l: [1, 2] }, startRun(f), { on: "bad", value: "soon" }, 1);
  assert.deepEqual(problemsOf(bad).map((p) => p.path), ["/on/bad/1"]);
  assert.deepEqual(problemsOf(pressFluid(f, { l: [1, 2] }, startRun(f), { on: "jump", value: "first" }, 1)).map((p) => p.path), ["/on/jump/0"]);
  // Peeking past the stack's depth is refused, never capped quietly.
  const deep = lower({ fluid: 1, start: "a", views: { a: [{ text: "a" }], b: [{ text: "b" }] }, on: { a: [{ peek: "a" }], b: [{ peek: "b" }] } });
  let run = startRun(deep);
  for (let i = 1; i < FLUID_MAX_STACK; i++) run = press(deep, run, i % 2 ? "b" : "a", 1).run;
  assert.equal(run.stack.length, FLUID_MAX_STACK);
  assert.match(problemsOf(pressFluid(deep, {}, run, { on: run.stack.at(-1)!.view === "a" ? "b" : "a" }, 1))[0]!.message, /would go 17 views deep/);
});

test("a run a host kept is checked before it runs, takes a press or a write", () => {
  const f = lower(program);
  const ok = startRun(f);
  for (const bad of [{ values: { ...ok.values, step: -1 }, stack: ok.stack }, { values: ok.values, stack: Array.from({ length: FLUID_MAX_STACK + 1 }, () => ({ view: "cook" })) }, { values: { ...ok.values, extra: 1 }, stack: ok.stack }, { values: ok.values, stack: [{ view: "nowhere" }] }, { values: { ...ok.values, timer: { endsAt: 1.5 } }, stack: ok.stack }]) {
    assert.ok(runProblems(f, bad).length, JSON.stringify(bad).slice(0, 80));
    assert.ok("problems" in renderFluid(f, data, bad as FluidRun, 1));
    assert.ok("problems" in pressFluid(f, data, bad as FluidRun, { on: "next" }, 1));
    assert.ok("problems" in writeFluid(f, bad as FluidRun, "/@/query", "x"));
  }
  assert.deepEqual(runProblems(f, ok), []);
});

test("a patch with a base applies only to a program at that revision, and a program with no revision refuses one", () => {
  assert.match(problemsOf(patchFluid(program, { base: "r9", start: "ingredients" }))[0]!.message, /has no revision/);
  assert.ok("program" in patchFluid(program, { start: "ingredients" }));
});

test("equal values are equal whatever the order of their keys", () => {
  const f = lower(once([{ text: "same", id: "same", when: { eq: ["/a", "/b"] } }, { text: "in", id: "in", when: { has: ["/l", "/b"] } }]));
  const shown = renderFluid(f, { a: { x: 1, y: 2 }, b: { y: 2, x: 1 }, l: [{ x: 1, y: 2 }] }, startRun(f), 1);
  assert.ok("tree" in shown);
  assert.ok(find(shown.tree, "same") && find(shown.tree, "in"));
});

test("repeated items keep distinct ids even where a repeated key and an escaped one would meet", () => {
  const f = lower(once([{ for: "/l", key: ".", each: [{ text: "{.}" }] }]));
  const shown = renderFluid(f, { l: ["a", "a", "a.", "a~1", "a", "a~d1"] }, startRun(f), 1);
  assert.ok("tree" in shown);
  const ids = nodes(shown.tree).map((n) => n.id);
  assert.equal(new Set(ids).size, ids.length, ids.join(" "));
});

test("updateBetween keeps a null apart from deleting, and refuses trees no update turns one into the other", () => {
  const cat = fluidCatalog(app);
  const t: ComposedNode = { id: "surface", component: "Stack", props: { direction: "vertical", gap: "medium" }, children: [] };
  for (const [prev, next] of [[{ a: 1, b: 2 }, { a: null, b: 2 }], [{ a: null }, {}], [{ a: 1 }, { a: { x: null } }], [{ a: 1 }, { b: 1 }]] as [Obj, Obj][]) {
    const between = updateBetween(t, prev, t, next);
    assert.ok("update" in between);
    assert.deepEqual(applyTreeUpdate(cat, t, prev, between.update), { tree: t, data: next }, JSON.stringify([prev, next]));
  }
  assert.match(problemsOf(updateBetween(t, {}, { ...t, id: "other" }, {}))[0]!.message, /different roots/);
  const twice = { ...t, children: [{ id: "x", component: "Separator", props: {}, children: [] }, { id: "x", component: "Separator", props: {}, children: [] }] };
  assert.match(problemsOf(updateBetween(twice, {}, twice, {}))[0]!.message, /names more than one node/);
});

test("the plain script runs every case in a bare JavaScript context, with no Node or browser API", () => {
  const ctx = vm.createContext({});
  vm.runInContext(fluidScript("test"), ctx);
  assert.equal(vm.runInContext("[typeof structuredClone, typeof TextEncoder, typeof process, typeof require, typeof window].join()", ctx), "undefined,undefined,undefined,undefined,undefined");
  const api = vm.runInContext("OuroFluid", ctx) as FluidApi & Record<string, unknown>;
  for (const name of ["compileFluid", "renderFluid", "pressFluid", "writeFluid", "patchFluid", "carryRun", "startRun", "fluidReads", "updateBetween", "runProblems", "validateTree", "loadCatalog", "applyTreeUpdate"]) assert.equal(typeof api[name], "function", name);
  // Values cross into the context as its own JSON, as a host's would.
  const inside = (v: unknown) => vm.runInContext(`JSON.parse(${JSON.stringify(JSON.stringify(v))})`, ctx) as unknown;
  for (const { name, c, catalog } of cases) assert.deepEqual(JSON.parse(JSON.stringify(replayCase(inside(catalog), inside(c) as typeof c, api))), c.expect, name);
});

// Regression tests for the re-review of 14fad00: each failed on that commit.

test("a timer that would end later than a run can hold refuses the whole press, from seconds or from a pause", () => {
  const f = lower(once([{ text: "x" }], { state: { t: { timer: null }, i: { index: "/l" } }, on: { go: [{ next: "i" }, { start: "t", seconds: "$value" }], resume: [{ next: "i" }, { start: "t" }] } }));
  const before = startRun(f);
  for (const value of ["1e308", String(Number.MAX_SAFE_INTEGER)]) {
    const r = pressFluid(f, { l: [1, 2] }, before, { on: "go", value }, 1);
    assert.deepEqual(problemsOf(r).map((p) => p.path), ["/on/go/1"], value);
  }
  const paused: FluidRun = { ...before, values: { ...before.values, t: { left: Number.MAX_SAFE_INTEGER } } };
  assert.deepEqual(runProblems(f, paused), []);
  assert.deepEqual(problemsOf(pressFluid(f, { l: [1, 2] }, paused, { on: "resume" }, 1)).map((p) => p.path), ["/on/resume/1"]);
  // Refused whole: the step before it changed nothing either.
  assert.deepEqual(paused.values.i, 0);
});

test("carryRun turns anything a host kept into a run runProblems accepts", () => {
  const f = lower(program);
  const ok = startRun(f);
  const bad: unknown[] = [
    null,
    "run",
    { values: null, stack: null },
    { values: { ...ok.values, timer: { left: 0 } }, stack: ok.stack },
    { values: { ...ok.values, timer: { endsAt: 1, left: 2 } }, stack: ok.stack },
    { values: { ...ok.values, timer: { endsAt: Number.NaN } }, stack: ok.stack },
    { values: { ...ok.values, timer: { endsAt: 1.5 } }, stack: ok.stack },
    { values: { ...ok.values, step: 2 ** 60 }, stack: ok.stack },
    { values: { ...ok.values, step: -1 }, stack: ok.stack },
    { values: ok.values, stack: [{ view: "cook", focus: 3, anchor: "instruction", extra: true }] },
    { values: ok.values, stack: [{ view: "cook" }, "ingredients", { view: "nowhere" }] },
  ];
  for (const run of bad) {
    const carried = carryRun(f, run);
    assert.deepEqual(runProblems(f, carried), [], JSON.stringify(run));
  }
  assert.deepEqual(carryRun(f, bad[9]).stack, [{ view: "cook", anchor: "instruction" }]);
});

test("a for, a list, a choose or a part's list read from text that isn't a reference is refused when the program lowers", () => {
  const local = { AppTags: { description: "Tags.", props: { tags: { description: "The tags.", type: { kind: "strings" as const } }, rows: { description: "Rows.", type: { kind: "terms" as const } } } } };
  const cat: Catalog = { ...app, components: { ...app.components, ...local } };
  const r = compileFluid(cat, once([{ for: "recipe/steps", each: [{ text: "x" }] }, { list: "steps" }, { choose: "Pick", bind: "@pick", options: "a, b" }, { part: "AppTags", props: { tags: "lunch", rows: "rows" } }], { state: { pick: { text: null } } }));
  assert.deepEqual(problemsOf(r).map((p) => p.path), ["/views/v/0/for", "/views/v/1/list", "/views/v/2/options", "/views/v/3/props/tags", "/views/v/3/props/rows"]);
});

test("updateBetween turns one data model into the next and back when a top-level key is empty", () => {
  const cat = fluidCatalog(app);
  const t: ComposedNode = { id: "surface", component: "Stack", props: { direction: "vertical", gap: "medium" }, children: [] };
  for (const [prev, next] of [[{ "": 1, b: 2 }, { b: 2 }], [{ b: 2 }, { "": 1, b: 2 }], [{ "": 1 }, { "": 2 }]] as [Obj, Obj][]) {
    const between = updateBetween(t, prev, t, next);
    assert.ok("update" in between);
    assert.deepEqual(applyTreeUpdate(cat, t, prev, between.update), { tree: t, data: next }, JSON.stringify([prev, next]));
  }
});

test("no state, event, view or block takes a name a pointer never follows", () => {
  const r = compileFluid(app, { fluid: 1, start: "constructor", state: { constructor: { text: "" } }, views: { constructor: [{ text: "x", id: "prototype" }] }, on: { prototype: [] } });
  assert.deepEqual(problemsOf(r).map((p) => p.path).sort(), ["/on/prototype", "/state/constructor", "/views/constructor", "/views/constructor/0/id"]);
  const ajv = new Ajv2020({ strict: true, allErrors: true, allowUnionTypes: true });
  ajv.addKeyword("x-ouro-limits");
  assert.equal(ajv.validate(schema, { fluid: 1, start: "v", state: { constructor: { text: "" } }, views: { v: [] } }), false);
});

test("the plain script builds the same from sources with Windows line ends", () => {
  const crlf = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8").replace(/\n/g, "\r\n");
  const ctx = vm.createContext({});
  vm.runInContext(fluidScript("test", crlf), ctx);
  const api = vm.runInContext("OuroFluid", ctx) as FluidApi;
  const inside = (v: unknown) => vm.runInContext(`JSON.parse(${JSON.stringify(JSON.stringify(v))})`, ctx) as unknown;
  const { c, catalog } = cases.find((x) => x.name === "cook-peek-resume.json")!;
  assert.deepEqual(JSON.parse(JSON.stringify(replayCase(inside(catalog), inside(c) as typeof c, api))), c.expect);
});

// Regression tests for the notes the re-review of 1f55d83 kept: each failed on v1.15.1.

test("a timer value passes only on its own keys, never on one its prototype gives", () => {
  const f = lower(once([{ text: "x" }], { state: { t: { timer: null } } }));
  const inherited = Object.assign(Object.create({ left: 5 }) as Obj, { other: 1 });
  assert.equal(runProblems(f, { values: { t: inherited }, stack: [{ view: "v" }] }).length, 1);
  assert.deepEqual(carryRun(f, { values: { t: inherited }, stack: [{ view: "v" }] }).values.t, null);
});

test("a list read from a state or a press's value is refused when the program lowers, as neither is a list", () => {
  const r = compileFluid(app, once([{ for: "@picked", each: [{ text: "x" }] }, { list: "$value" }], { state: { picked: { text: null } } }));
  assert.deepEqual(problemsOf(r).map((p) => p.path), ["/views/v/0/for", "/views/v/1/list"]);
});
