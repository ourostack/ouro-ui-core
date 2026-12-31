import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import * as rule from "../src/ideas.mts";
import { ideasCaseDifferences, ideasWords, type IdeasCase, type IdeasCases } from "../src/ideas.mts";

const cases = JSON.parse(await readFile(new URL("../standard/hx/ideas.cases.json", import.meta.url), "utf8")) as IdeasCases;

for (const c of cases.cases) test(`ideas case: ${c.why}`, () => assert.deepEqual(ideasCaseDifferences(c), []));

test("every kind of ideas case is covered, and no case is written twice", () => {
  const kinds: IdeasCase["do"][] = ["read", "before-send", "came-back", "status", "name", "news", "sections"];
  assert.deepEqual(kinds.filter((kind) => !cases.cases.some((c) => c.do === kind)), []);
  assert.equal(new Set(cases.cases.map((c) => c.why)).size, cases.cases.length);
});

test("a kit's rule that says something else fails its case, in words that name the field", () => {
  const c = cases.cases.find((c) => c.why === "one other")!;
  const [difference, ...rest] = ideasCaseDifferences(c, { ...rule, statusFor: () => "1 vote" });
  assert.match(difference!, /^says: "1 vote" where the case says "You and 1 other want this\./);
  assert.deepEqual(rest, []);
});

test("the words the rule says are the words in the cases file", () => {
  for (const [name, words] of Object.entries(ideasWords)) {
    assert.equal(cases.words[name]?.replace("{device}", "device"), words, name);
  }
});

test("each piece of news a case expects is in the words, once its names are filled in", () => {
  const starts = Object.values(cases.words).map((words) => words.split("{")[0]!).filter(Boolean);
  const said = cases.cases.filter((c) => c.do === "news").flatMap((c) => (typeof c.expect["says"] === "string" ? [c.expect["says"]] : []));
  assert.ok(said.length > 4);
  for (const words of said) assert.ok(starts.some((start) => words.startsWith(start)), words);
});
