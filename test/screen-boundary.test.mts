import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { readScreenCases } from "../scripts/screen-conformance.mts";
import { loadCatalog } from "../src/a2ui.mts";
import { applyTreeUpdate, COMPONENTS, treeUpdateProblems, type Catalog, type ComposedNode } from "../src/composed.mts";
import { compileFluid } from "../src/fluid.mts";
import { mcpAppTreeResult, mcpAppTreeUpdateResult } from "../src/mcp-app.mts";

const catalog: Catalog = { catalogId: "test", components: { ...COMPONENTS, "Screen.Button": { description: "Button", props: {} } }, actions: {} };
const tree: ComposedNode = { id: "root", component: "Card", props: {}, children: [] };
const update = {};

test("loadCatalog refuses a screen part", () => {
  assert.throws(() => loadCatalog({ catalogId: "test", components: { "Screen.Button": {} } }), /Screen\.Button/);
});

test("mcpAppTreeResult refuses a screen catalog even when the tree uses no screen part", () => {
  assert.throws(() => mcpAppTreeResult({ text: "Card", catalog, tree }), /Screen\.Button/);
});

test("mcpAppTreeUpdateResult refuses a screen catalog even for an empty update", () => {
  assert.throws(() => mcpAppTreeUpdateResult({ text: "Card", catalog, update }), /Screen\.Button/);
});

test("treeUpdateProblems refuses a screen catalog even for an empty update", () => {
  assert.match(JSON.stringify(treeUpdateProblems(catalog, update)), /Screen\.Button/);
});

test("applyTreeUpdate refuses a screen catalog even for an empty update", () => {
  assert.match(JSON.stringify(applyTreeUpdate(catalog, tree, undefined, update)), /Screen\.Button/);
});

test("compileFluid refuses a screen catalog even when the program uses no screen part", () => {
  const result = compileFluid(catalog, { fluid: 1, start: "main", views: { main: [] } });
  assert.ok("problems" in result);
  assert.match(JSON.stringify(result.problems), /Screen\.Button/);
});

// The kits read this list from the shared cases. Core's next function that takes an agent's catalog joins it by hand.
test("each function the screen cases list is tested here", async () => {
  const { cases } = await readScreenCases();
  assert.deepEqual(cases.refusers, ["loadCatalog", "treeUpdateProblems", "applyTreeUpdate", "compileFluid", "mcpAppTreeResult", "mcpAppTreeUpdateResult"]);
  const here = await readFile(new URL(import.meta.url), "utf8");
  for (const name of cases.refusers) assert.match(here, new RegExp(`^test\\("${name} refuses`, "m"));
});

test("a catalog with no components has no screen part in it", () => {
  assert.deepEqual(treeUpdateProblems({ catalogId: "test", actions: {} } as unknown as Catalog, {}), []);
});
