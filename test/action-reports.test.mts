import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { actionReportsCaseDifferences, outcomeOfState, runActionReportsCase, type ActionReportsCase, type ActionReportsCases, type ReportObservation } from "../src/action-reports.mts";

const root = new URL("../", import.meta.url);
const { cases } = JSON.parse(await readFile(new URL("standard/hx/action-reports.cases.json", root), "utf8")) as ActionReportsCases;

for (const c of cases) test(`piece action-reports/${c.id}: pass`, () => assert.deepEqual(actionReportsCaseDifferences(c, runActionReportsCase(c)), []));

test("action report cases have unique ids, and the rule runs without host APIs", async () => {
  assert.equal(new Set(cases.map((c) => c.id)).size, cases.length);
  const source = await readFile(new URL("src/action-reports.mts", root), "utf8");
  const script = stripTypeScriptTypes(source).replace(/^export /gm, "");
  assert.equal(runInNewContext(`${script}\ncases.flatMap((c) => actionReportsCaseDifferences(c, runActionReportsCase(c))).length`, { cases }), 0);
});

test("every state an Ouro Action can end in has a case, and only done counts as worked", async () => {
  const rust = await readFile(new URL("rust/ouro-ax/src/outcome.rs", root), "utf8");
  const list = /OUTCOME_STATES: \[&str; \d+\] = \[([^\]]+)\]/.exec(rust)![1]!;
  const states = [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
  const covered = new Set(cases.flatMap((c) => (c.do === "state" ? [c.with.state] : [])));
  assert.deepEqual(states.filter((state) => !covered.has(state)), []);
  assert.deepEqual(states.filter((state) => outcomeOfState(state) === "worked"), ["done"]);
});

test("the comparison refuses what a wrong kit would give", () => {
  const find = (id: string) => cases.find((c) => c.id === id) as Extract<ActionReportsCase, { do: "replay" }>;
  const wrong = (id: string, change: (got: ReportObservation) => void, late = 0) => {
    const got = structuredClone(find(id).expect);
    change(got);
    return actionReportsCaseDifferences(find(id), got, late);
  };
  const first = (got: ReportObservation) => got.heard.a![0]! as unknown as Record<string, unknown>;

  assert.deepEqual(wrong("the-report", (got) => { first(got).screen = "Recipe"; }), ['heard.a[0].screen: "Recipe" where the case says nothing']);
  assert.equal(wrong("ends-action-uncertain", (got) => { first(got).outcome = "worked"; }).length, 1);
  assert.equal(wrong("the-version", (got) => { delete first(got).version; }).length, 1);
  assert.equal(wrong("first-finish", (got) => { got.heard.a!.push(got.heard.a![0]!); }).length, 1);
  assert.equal(wrong("nothing-plugged-in", (got) => { got.heard.a = []; }).length, 1);
  assert.equal(wrong("ends-throws", (got) => { got.gaveBack = ["changed"]; }).length, 1);

  assert.deepEqual(wrong("the-report", (got) => { first(got).ms = 55; }, 20), []);
  for (const ms of [39, 61, 40.5, "40"]) assert.equal(wrong("the-report", (got) => { first(got).ms = ms; }, 20).length, 1, String(ms));
  assert.deepEqual(wrong("the-report", (got) => { first(got).ms = 41; }, 0.6), []);
  assert.equal(wrong("two-at-once", (got) => { got.heard.a![1]!.ms = 30; }, 9).length, 1);
  assert.equal(wrong("nothing-plugged-in", (got) => { delete (got as Partial<ReportObservation>).heard; }).length, 1);
  for (const c of cases) assert.ok(actionReportsCaseDifferences(c, undefined).length > 0, c.id);
});
