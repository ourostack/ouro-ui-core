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
    let layout = "single";
    let open = true;
    const anchors = new Set<string>();
    for (const step of c.steps) {
      const targets: Record<string, (string | undefined)[]> = {
        "scroll-text": ["middle", "late", "near-end", "top"],
        "scroll-rows": ["row-20", "row-30"],
        layout: ["single", "split", "fit"],
        bounce: ["text"],
        next: [undefined],
        leave: [undefined],
        open: [undefined],
      };
      assert.ok(targets[step.do]?.includes(step.target), `${c.id}: ${step.do} ${step.target}`);
      if (step.do === "open") {
        assert.equal(open, false, c.id);
        open = true;
      } else {
        assert.equal(open, true, c.id);
      }
      if (step.do === "leave") open = false;
      if (step.do === "layout") layout = step.target!;
      if (step.do === "bounce") assert.notEqual(layout, "single", c.id);
      if (step.do === "scroll-text" && step.target !== "top") anchors.add(step.target!);
      if (step.do === "next") anchors.clear();
      assert.ok(step.expect && Object.keys(step.expect).length, c.id);
      for (const [key, value] of Object.entries(step.expect)) {
        const values: Record<string, string[]> = {
          text: ["middle", "late", "near-end", "top", "all"],
          rows: ["row-1", "row-20", "row-30"],
          single: ["row-20", "row-30"],
          page: ["closed"],
          layout: ["single", "split", "fit"],
        };
        assert.ok(values[key]?.includes(value), `${c.id}: ${key} ${value}`);
        if (key === "text" && !["top", "all"].includes(value)) assert.ok(anchors.has(value), `${c.id}: ${value} not recorded`);
        if (key === "rows") assert.notEqual(layout, "single", c.id);
        if (key === "single") assert.equal(layout, "single", c.id);
        if (key === "layout") assert.equal(value, layout, c.id);
        if (key === "page") assert.equal(open, false, c.id);
      }
    }
  }
});

test("the shared cases cover the reader's place through layout and page changes", () => {
  const steps = (id: string) => {
    const c = vector.cases.find((entry) => entry.id === id);
    assert.ok(c, id);
    return c.steps;
  };
  assert.deepEqual(steps("split").at(-1), { do: "layout", target: "split", expect: { text: "middle", rows: "row-20" } });
  assert.deepEqual(steps("last-pane-wins").at(-1), { do: "layout", target: "single", expect: { single: "row-30" } });
  assert.deepEqual(steps("text-pane-wins").at(-1), { do: "layout", target: "single", expect: { text: "middle" } });
  assert.deepEqual(steps("restoration-keeps-last-pane").slice(2, 5), [
    { do: "layout", target: "split", expect: { text: "middle", rows: "row-20" } },
    { do: "layout", target: "fit", expect: { text: "all", rows: "row-20" } },
    { do: "layout", target: "single", expect: { single: "row-20" } },
  ]);
  assert.deepEqual(steps("restoration-keeps-last-pane").slice(-2), [
    { do: "layout", target: "split", expect: { text: "late", rows: "row-20" } },
    { do: "layout", target: "single", expect: { text: "late" } },
  ]);
  assert.deepEqual(steps("fitting-text").at(-1), { do: "layout", target: "split", expect: { text: "middle" } });
  assert.deepEqual(steps("past-text").at(-1), { do: "layout", target: "split", expect: { text: "middle", rows: "row-20" } });
  assert.deepEqual(steps("pause-on-way").at(-1), { do: "layout", target: "split", expect: { text: "late", rows: "row-20" } });
  assert.deepEqual(steps("last-lines-visible").at(-1), { do: "layout", target: "split", expect: { text: "near-end" } });
  assert.deepEqual(steps("bounce").slice(-2), [
    { do: "layout", target: "single", expect: { single: "row-20" } },
    { do: "layout", target: "split", expect: { text: "middle" } },
  ]);
  assert.deepEqual(steps("top").at(-1), { do: "layout", target: "split", expect: { text: "top" } });
  assert.deepEqual(steps("next-step").slice(-2), [
    { do: "next", expect: { layout: "split", text: "top", rows: "row-1" } },
    { do: "layout", target: "single", expect: { text: "top" } },
  ]);
  assert.deepEqual(steps("reopen").at(-1), { do: "open", expect: { layout: "split", text: "top", rows: "row-1" } });
  assert.deepEqual(steps("next-step-single").slice(-2), [
    { do: "next", expect: { layout: "single", text: "top" } },
    { do: "layout", target: "split", expect: { text: "top", rows: "row-1" } },
  ]);
});
