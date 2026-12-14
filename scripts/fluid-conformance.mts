// Writes, or checks, what each Ouro Fluid conformance case must give, using the reference runtime in src/fluid.mts, and
// the JSON Schema a host admits a program, a patch, a run or a press with before it reaches a runtime.
//   node scripts/fluid-conformance.mts           write each case's "expect", and standard/hx/fluid/program.schema.json
//   node scripts/fluid-conformance.mts --check   fail when either differs from what write gives
//   node scripts/fluid-conformance.mts --sizes   print how big an authored patch is beside the tree it changes, by panes
// A case (standard/hx/fluid/cases/) is a catalog, the app's data, a program and a script of what happens, each at a
// time in milliseconds: a press, a field's write or a live patch, or nothing (the first entry starts the run). Its
// "expect" has an entry per script entry: the run, the tree the person sees, the surface's text and flag states as
// the fields read them (`surface`, the data model's `/@`), and `wakeAt`, `focus` and `anchor` when there are any; an
// entry the runtime refuses has its `problems` too, and the run and tree as they were. A case named invalid-* has a
// program that doesn't lower, and its "expect" is the problems. Every kit that runs Fluid replays every case and must
// match (docs/decisions/2026-12-14-ouro-fluid.md).
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadCatalog as loadCatalogTs } from "../src/a2ui.mts";
import type { ComposedNode, Json } from "../src/composed.mts";
import { MAX_NESTING } from "../src/composed.mts";
import { carryRun, compileFluid, FLUID_BACK, FLUID_BLOCK_MODS, FLUID_BLOCKS, FLUID_MAX_BLOCKS, FLUID_MAX_BYTES, FLUID_MAX_DEPTH, FLUID_MAX_NODES, FLUID_MAX_STACK, FLUID_STEPS, FLUID_VERSION, patchFluid, pressFluid, renderFluid, startRun, writeFluid, type CompiledFluid, type FluidPress, type FluidProblem, type FluidProgram, type FluidRun } from "../src/fluid.mts";

export interface FluidCase {
  description: string;
  catalog: string;
  data: Json;
  program: unknown;
  script: { at: number; press?: FluidPress; write?: { pointer: string; value: Json }; patch?: unknown }[];
  expect?: unknown;
}

/** The functions a replay calls: core's own, or a build of them such as the plain script's `OuroFluid`. */
export interface FluidApi {
  loadCatalog: typeof loadCatalogTs;
  compileFluid: typeof compileFluid;
  startRun: typeof startRun;
  pressFluid: typeof pressFluid;
  writeFluid: typeof writeFluid;
  patchFluid: typeof patchFluid;
  carryRun: typeof carryRun;
  renderFluid: typeof renderFluid;
}

const coreApi: FluidApi = { loadCatalog: loadCatalogTs, compileFluid, startRun, pressFluid, writeFluid, patchFluid, carryRun, renderFluid };

/** What a case gives: the problems of a program that doesn't lower, or an entry for each script entry. */
export function replayCase(catalog: unknown, c: FluidCase, api: FluidApi = coreApi): { problems: FluidProblem[] } | Record<string, unknown>[] {
  const { loadCatalog, compileFluid, startRun, pressFluid, writeFluid, patchFluid, carryRun, renderFluid } = api;
  const cat = loadCatalog(catalog);
  const lowered = compileFluid(cat, c.program);
  if ("problems" in lowered) return { problems: lowered.problems };
  let f: CompiledFluid = lowered.fluid;
  let program = c.program as unknown as FluidProgram;
  let run: FluidRun = startRun(f);
  return c.script.map((entry) => {
    let problems: FluidProblem[] | undefined;
    let moved: { focus?: string; anchor?: string } = {};
    if (entry.press) {
      const r = pressFluid(f, c.data, run, entry.press, entry.at);
      if ("problems" in r) problems = r.problems;
      else ({ run, ...moved } = r);
    } else if (entry.write) {
      const r = writeFluid(f, run, entry.write.pointer, entry.write.value);
      if ("problems" in r) problems = r.problems;
      else run = r.run;
    } else if (entry.patch !== undefined) {
      const p = patchFluid(program, entry.patch);
      const next = "problems" in p ? p : compileFluid(cat, p.program);
      if ("problems" in next) problems = next.problems;
      else {
        program = (p as { program: FluidProgram }).program;
        f = next.fluid;
        run = carryRun(f, run);
      }
    }
    const shown = renderFluid(f, c.data, run, entry.at);
    if ("problems" in shown) return { ...(problems ? { problems } : {}), run, renderProblems: shown.problems };
    return { ...(problems ? { problems } : {}), run, tree: shown.tree, surface: shown.data["@"]!, ...(shown.wakeAt === undefined ? {} : { wakeAt: shown.wakeAt }), ...moved };
  });
}

/**
 * The JSON Schema (2020-12) of a program, a patch, a run and a press, built from src/fluid.mts's own tables, so it can't
 * drift from the runtime. It admits the shape only: what a reference names (a state, a view, an event, the catalog's
 * actions and components) only compileFluid checks. `x-ouro-limits` are the limits a host checks before it parses deeper.
 */
export function fluidSchema(): Record<string, unknown> {
  const ref = (name: string) => ({ $ref: `#/$defs/${name}` });
  const nullable = (name: string) => ({ oneOf: [ref(name), { type: "null" }] });
  const reserved = { not: { enum: ["constructor", "prototype"] } };
  const byName = (value: unknown, pattern = "^[a-z][A-Za-z0-9]*$") => ({ type: "object", propertyNames: { pattern, ...reserved }, additionalProperties: value });
  const mod: Record<string, unknown> = {
    id: ref("id"),
    when: ref("condition"),
    label: { type: "string" },
    gap: { enum: ["none", "small", "medium", "large"] },
    level: { enum: [1, 2, 3] },
    muted: { type: "boolean" },
    tone: { type: "string" },
    alt: { type: "string" },
    aspect: { type: "string" },
    item: { type: "string" },
    ordered: { type: "boolean" },
    detail: { type: "string" },
    bind: { type: "string" },
    hint: { type: "string" },
    number: { type: "boolean" },
    multiline: { type: "boolean" },
    options: { oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }] },
    on: { type: "string" },
    with: {},
    primary: { type: "boolean" },
    current: ref("condition"),
    input: { type: "object" },
    props: { type: "object" },
    children: ref("blocks"),
    each: ref("blocks"),
    empty: ref("blocks"),
    where: ref("condition"),
    sort: { type: "string" },
    key: { type: "string" },
    take: { type: "integer", minimum: 1 },
  };
  const kindValue: Record<string, unknown> = {
    card: ref("blocks"),
    column: ref("blocks"),
    row: ref("blocks"),
    list: { oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }] },
    terms: { type: "array", items: { type: "array", prefixItems: [{ type: "string" }, { type: "string" }], minItems: 2, maxItems: 2 } },
    separator: { const: true },
    action: { type: "string" },
    part: { type: "string", pattern: "^[A-Z][A-Za-z0-9]*$" },
    for: { type: "string" },
  };
  const blocks = Object.entries(FLUID_BLOCKS).map(([kind, def]) => ({
    type: "object",
    required: [kind, ...(def.needs ?? [])],
    properties: Object.fromEntries([[kind, kindValue[kind] ?? { type: "string" }], ...[...FLUID_BLOCK_MODS, ...def.mods].map((m) => [m, mod[m] ?? {}])]),
    additionalProperties: false,
  }));
  const steps = Object.entries(FLUID_STEPS).map(([op, on]) => ({
    type: "object",
    required: [op, ...(op === "set" ? ["to"] : [])],
    properties: { [op]: on === "back" ? { const: true } : on === "view" ? ref("id") : ref("name"), when: ref("condition"), ...(op === "set" ? { to: {} } : op === "start" ? { seconds: {} } : {}) },
    additionalProperties: false,
  }));
  const state = { oneOf: [{ type: "object", required: ["text"], properties: { text: { type: ["string", "null"] } }, additionalProperties: false }, { type: "object", required: ["flag"], properties: { flag: { type: "boolean" } }, additionalProperties: false }, { type: "object", required: ["index"], properties: { index: { type: "string", pattern: "^/" } }, additionalProperties: false }, { type: "object", required: ["timer"], properties: { timer: { type: "null" } }, additionalProperties: false }] };
  const read = { type: "object", required: ["action"], properties: { action: { type: "string" }, input: { type: "object" } }, additionalProperties: false };
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: "https://github.com/ourostack/ouro-ui-core/blob/main/standard/hx/fluid/program.schema.json",
    title: "Ouro Fluid",
    description: "A surface's behaviour as data (docs/decisions/2026-12-14-ouro-fluid.md): a program, a patch to one, a run and a press. Generated by scripts/fluid-conformance.mts from src/fluid.mts; never edit it. It admits the shape; compileFluid checks every reference against the program and the app's catalog.",
    "x-ouro-limits": { maxBytes: FLUID_MAX_BYTES, maxDepth: FLUID_MAX_DEPTH, maxBlocks: FLUID_MAX_BLOCKS, maxNodes: FLUID_MAX_NODES, maxStack: FLUID_MAX_STACK, maxNesting: MAX_NESTING },
    $ref: "#/$defs/program",
    $defs: {
      name: { type: "string", pattern: "^[a-z][A-Za-z0-9]*$", ...reserved },
      id: { type: "string", pattern: "^[A-Za-z][A-Za-z0-9_-]*$", ...reserved },
      condition: { oneOf: [{ type: "string" }, { type: "object", minProperties: 1, maxProperties: 1, properties: { eq: { type: "array", minItems: 2, maxItems: 2 }, has: { type: "array", minItems: 2, maxItems: 2 }, not: ref("condition"), all: { type: "array", minItems: 1, items: ref("condition") }, any: { type: "array", minItems: 1, items: ref("condition") } }, additionalProperties: false }] },
      block: { oneOf: blocks },
      blocks: { type: "array", items: ref("block") },
      step: { oneOf: steps },
      state,
      read,
      program: { type: "object", required: ["fluid", "start", "views"], properties: { fluid: { const: FLUID_VERSION }, rev: { type: "string" }, start: ref("id"), views: { ...byName(ref("blocks"), "^[A-Za-z][A-Za-z0-9_-]*$"), minProperties: 1 }, state: byName(ref("state")), on: byName({ type: "array", items: ref("step") }), reads: { type: "object", propertyNames: { pattern: "^/" }, additionalProperties: ref("read") } }, additionalProperties: false },
      patch: { type: "object", properties: { base: { type: "string" }, rev: { type: "string" }, start: ref("id"), views: byName({ oneOf: [ref("blocks"), { type: "null" }] }, "^[A-Za-z][A-Za-z0-9_-]*$"), state: byName(nullable("state")), on: byName({ oneOf: [{ type: "array", items: ref("step") }, { type: "null" }] }), blocks: byName(nullable("block"), "^[A-Za-z][A-Za-z0-9_-]*$"), reads: { type: "object", propertyNames: { pattern: "^/" }, additionalProperties: nullable("read") } }, additionalProperties: false },
      run: { type: "object", required: ["values", "stack"], properties: { values: byName({}), stack: { type: "array", minItems: 1, maxItems: FLUID_MAX_STACK, items: { type: "object", required: ["view"], properties: { view: ref("id"), focus: { type: "string" }, anchor: { type: "string" } }, additionalProperties: false } } }, additionalProperties: false },
      press: { type: "object", required: ["on"], properties: { on: { anyOf: [ref("name"), { const: FLUID_BACK }] }, value: { type: "string" }, from: { type: "string" }, anchor: { type: "string" } }, additionalProperties: false },
    },
  };
}

/** One benchmark row: panes on the board, bytes of UTF-8 JSON, and how many panes the patch visibly changed. */
export interface PaneSize {
  panes: number;
  delta: number;
  program: number;
  tree: number;
  changed: number;
}

/**
 * How big an authored patch is beside what it changes, as a board grows, in two benchmarks kept apart. `local`: a board
 * that writes each of its panes out, and a patch giving only the first pane a filter. `broad`: a board that repeats one
 * pane over its data, and one shared decision (a count on every pane, and one filter for all of them) that changes
 * every pane. Both are hand-written programs on synthetic data, not a model's output. `changed` counts the panes whose
 * rendered subtree differs after the patch.
 */
export function paneSizes(counts: readonly number[] = [1, 2, 4, 8, 16, 32]): { local: PaneSize[]; broad: PaneSize[] } {
  const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;
  const catalog = loadCatalogTs(JSON.parse(readFileSync(new URL("../standard/hx/a2ui/conformance/recipe.catalog.json", import.meta.url), "utf8")));
  const items = (at: string, where?: unknown) => ({ for: at, ...(where ? { where } : {}), key: "./name", each: [{ button: "{./name}", on: "open", with: "./name" }] });
  const board = (blocks: unknown[]) => ({ fluid: 1, start: "board", state: { opened: { text: null } }, views: { board: blocks }, on: { open: [{ set: "opened", to: "$value" }] } }) as unknown as FluidProgram;
  const local = {
    program: (panes: number) => board([{ row: Array.from({ length: panes }, (_, i) => ({ card: [{ heading: `Pane {/panes/${i}/title}`, level: 2 }, items(`/panes/${i}/items`)], id: `pane${i}` })), id: "panes" }]),
    delta: { state: { filter: { text: "" } }, blocks: { pane0: { card: [{ field: "Filter", bind: "@filter" }, items("/panes/0/items", { has: ["./name", "@filter"] })] } } },
    paneId: (i: number) => `pane${i}`,
  };
  const broad = {
    program: () => board([{ row: [{ for: "/panes", key: "./title", id: "pane-list", each: [{ card: [{ heading: "Pane {./title}", level: 2 }, items("./items")], id: "pane" }] }], id: "panes" }]),
    delta: { state: { filter: { text: "" } }, blocks: { panes: { column: [{ field: "Filter every pane", bind: "@filter" }, { row: [{ for: "/panes", key: "./title", id: "pane-list", each: [{ card: [{ heading: "Pane {./title}", level: 2 }, { badge: "{./items|count} items" }, items("./items", { has: ["./name", "@filter"] })], id: "pane" }] }] }] } } },
    paneId: (i: number) => `pane.${i + 1}`,
  };
  const measure = (bench: { program: (panes: number) => FluidProgram; delta: unknown; paneId: (i: number) => string }) =>
    counts.map((panes) => {
      const data = { panes: Array.from({ length: panes }, (_, i) => ({ title: `${i + 1}`, items: Array.from({ length: 6 }, (_, j) => ({ name: `Item ${i + 1}.${j + 1}` })) })) };
      const program = bench.program(panes);
      const patched = patchFluid(program, bench.delta);
      if ("problems" in patched) throw new Error(JSON.stringify(patched.problems));
      const trees = [program, patched.program].map((p) => {
        const lowered = compileFluid(catalog, p);
        if ("problems" in lowered) throw new Error(JSON.stringify(lowered.problems));
        const shown = renderFluid(lowered.fluid, data, startRun(lowered.fluid), 0);
        if ("problems" in shown) throw new Error(JSON.stringify(shown.problems));
        return shown.tree;
      });
      const find = (n: ComposedNode, id: string): ComposedNode | undefined => (n.id === id ? n : n.children.map((c) => find(c, id)).find(Boolean));
      const changed = Array.from({ length: panes }, (_, i) => bench.paneId(i)).filter((id) => JSON.stringify(find(trees[0]!, id)) !== JSON.stringify(find(trees[1]!, id))).length;
      return { panes, delta: bytes(bench.delta), program: bytes(program), tree: bytes(trees[0]), changed };
    });
  return { local: measure(local), broad: measure(broad) };
}

/** The modules the plain script joins, each after the ones it imports. */
export const FLUID_SCRIPT_MODULES = ["src/composed.mts", "src/mcp-app.mts", "src/a2ui.mts", "src/fluid.mts"];

/**
 * Ouro Fluid with the composed module, its MCP Apps and A2UI adapters as one plain script, for a host whose JavaScript
 * engine reads neither modules nor TypeScript, such as JavaScriptCore in an Apple app: Node's own type stripping, the
 * imports and re-exports between the modules taken out, and every export set on `globalThis.OuroFluid`. It needs no
 * Node or browser API: `structuredClone`, where the engine lacks it, copies through JSON, which every value here is.
 */
export function fluidScript(version: string, read: (path: string) => string = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8")): string {
  const parts = FLUID_SCRIPT_MODULES.map((path) => {
    const source = read(path).replace(/^(?:import|export) \{[^}]*\} from "\.\/[a-z-]+\.mts";\r?\n/gm, "");
    const js = stripTypeScriptTypes(source, { mode: "strip" });
    if (/^\s*(?:import\b|export\s*\{|export\s+\*)/m.test(js)) throw new Error(`${path} imports or re-exports in a way the plain script can't join. Fix: import and re-export only from ./<module>.mts, one statement each.`);
    return js;
  });
  const names: string[] = [];
  const body = parts
    .map((js) =>
      js.replace(/^export (const|function|class|let) ([A-Za-z_$][\w$]*)/gm, (_, kind: string, name: string) => {
        names.push(name);
        return `${kind} ${name}`;
      }),
    )
    .join("\n");
  if (/^export\b/m.test(body)) throw new Error("a module exports something the plain script can't name. Fix: export const, function or class.");
  return [
    `// Ouro UI core ${version}: ${FLUID_SCRIPT_MODULES.join(", ")} as one plain script, built by scripts/fluid-conformance.mts. It sets`,
    "// globalThis.OuroFluid to every export. Never edit it: vendor it from a release by its hash.",
    "(function (root) {",
    '"use strict";',
    'const structuredClone = typeof root.structuredClone === "function" ? root.structuredClone.bind(root) : (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));',
    body,
    `root.OuroFluid = Object.freeze({ ${names.join(", ")} });`,
    "})(globalThis);",
    "",
  ].join("\n");
}

const schemaPath = fileURLToPath(new URL("../standard/hx/fluid/program.schema.json", import.meta.url));
const casesDir = fileURLToPath(new URL("../standard/hx/fluid/cases/", import.meta.url));
const catalogsDir = fileURLToPath(new URL("../standard/hx/a2ui/conformance/", import.meta.url));
/** A file's text with Windows line ends read as Unix ones, so a checkout that converts them compares the same. */
const unixLines = (text: string) => text.replace(/\r\n/g, "\n");

export async function readCases(): Promise<{ name: string; c: FluidCase; catalog: unknown }[]> {
  const names = (await readdir(casesDir)).filter((n) => n.endsWith(".json")).sort();
  return Promise.all(
    names.map(async (name) => {
      const c = JSON.parse(await readFile(join(casesDir, name), "utf8")) as FluidCase;
      return { name, c, catalog: JSON.parse(await readFile(join(catalogsDir, c.catalog), "utf8")) };
    }),
  );
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv.includes("--sizes")) {
  const sizes = paneSizes();
  for (const [name, rows] of [["Local: one pane gets a filter", sizes.local], ["Broad: one shared decision changes every pane", sizes.broad]] as const) {
    process.stdout.write(`\n${name}\n\n| Panes | Authored patch | Program | Tree it changes | Patch / tree | Panes changed |\n| ---: | ---: | ---: | ---: | ---: | ---: |\n`);
    for (const r of rows) process.stdout.write(`| ${r.panes} | ${r.delta} B | ${r.program} B | ${r.tree} B | ${((100 * r.delta) / r.tree).toFixed(1)}% | ${r.changed} |\n`);
  }
} else if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const check = process.argv.includes("--check");
  let drift = 0;
  const cases = await readCases();
  for (const { name, c, catalog } of cases) {
    const expect = replayCase(catalog, c);
    if (name.startsWith("invalid-") !== "problems" in expect) throw new Error(`${name}: ${"problems" in expect ? `doesn't lower: ${JSON.stringify(expect.problems)}` : "lowers, but its name says it shouldn't"}.`);
    const text = `${JSON.stringify({ description: c.description, catalog: c.catalog, data: c.data, program: c.program, script: c.script, expect }, null, 2)}\n`;
    const path = join(casesDir, name);
    if (!check) await writeFile(path, text);
    else if (unixLines(await readFile(path, "utf8")) !== text) {
      drift++;
      process.stderr.write(`fluid: ${name} differs from what the reference runtime gives. Fix: run pnpm fluid:generate and review the diff.\n`);
    }
  }
  const schema = `${JSON.stringify(fluidSchema(), null, 2)}\n`;
  if (!check) await writeFile(schemaPath, schema);
  else if (unixLines(await readFile(schemaPath, "utf8").catch(() => "")) !== schema) {
    drift++;
    process.stderr.write("fluid: standard/hx/fluid/program.schema.json differs from what src/fluid.mts's tables give. Fix: run pnpm fluid:generate and review the diff.\n");
  }
  if (drift) process.exit(1);
  process.stdout.write(`fluid: ${cases.length} conformance cases and the program schema ${check ? "match the reference" : "written"}.\n`);
}
