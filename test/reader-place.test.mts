import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

type Step = { do: string; target?: string; expect?: Record<string, string> };
type Case = { id: string; steps: Step[] };
const vector = JSON.parse(await readFile(new URL("../standard/hx/reader-place.cases.json", import.meta.url), "utf8")) as {
  version: string;
  cases: Case[];
};

test("reader-place cases have distinct names and observable results", () => {
  assert.match(vector.version, /^\d+\.\d+\.\d+$/);
  assert.equal(new Set(vector.cases.map((c) => c.id)).size, vector.cases.length);
  for (const c of vector.cases) {
    assert.ok(c.steps.length, c.id);
    for (const step of c.steps) assert.ok(step.do && step.expect && Object.keys(step.expect).length, c.id);
  }
});

test("the shared cases cover the reader's place through layout and page changes", () => {
  const steps = (id: string) => {
    const c = vector.cases.find((entry) => entry.id === id);
    assert.ok(c, id);
    return c.steps;
  };
  assert.deepEqual(steps("split")[2], { do: "layout", target: "split", expect: { text: "middle", rows: "row-20" } });
  assert.deepEqual(steps("last-pane-wins").at(-1), { do: "layout", target: "single", expect: { single: "row-30" } });
  assert.deepEqual(steps("fitting-text").at(-1), { do: "layout", target: "split", expect: { text: "middle" } });
  assert.deepEqual(steps("past-text").at(-1), { do: "layout", target: "split", expect: { text: "middle", rows: "row-20" } });
  assert.deepEqual(steps("bounce").slice(-2), [
    { do: "layout", target: "single", expect: { single: "row-20" } },
    { do: "layout", target: "split", expect: { text: "middle" } },
  ]);
  assert.deepEqual(steps("top").at(-1), { do: "layout", target: "split", expect: { text: "top" } });
  assert.deepEqual(steps("next-step").slice(-2), [
    { do: "next", expect: { text: "top", rows: "row-1" } },
    { do: "layout", target: "single", expect: { text: "top" } },
  ]);
  assert.deepEqual(steps("reopen").at(-1), { do: "open", expect: { text: "top", rows: "row-1" } });
});
