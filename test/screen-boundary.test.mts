import assert from "node:assert/strict";
import { test } from "node:test";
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
