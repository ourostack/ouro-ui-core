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

test("a kit that keeps a field the page shouldn't have fails a case, wherever the field is", () => {
  const c = cases.cases.find((c) => c.why.startsWith("a sender's name,"))!;
  const kept = (find: (page: rule.IdeasPage) => object) => (value: unknown) => {
    const page = rule.readPage(value);
    Object.assign(find(page), { author: "Robin" });
    return page;
  };
  for (const find of [(page: rule.IdeasPage) => page.others[0]!, (page: rule.IdeasPage) => page.others.find(({ drawing }) => drawing)!.drawing!])
    assert.notDeepEqual(ideasCaseDifferences(c, { ...rule, readPage: kept(find) }), []);
});

/** Sentences a kit fills in or says itself, which no case works out. */
const kitsOwn = {
  newInApp: "New in {app}",
  newThing: "New: {name}",
  tellMePhone: "Tell me on my phone",
  loading: "Loading ideas",
  expanded: "Expanded",
  collapsed: "Collapsed",
};
const filled: Record<string, string> = { count: "[\\d,]+", company: "[^.]+", companies: "[^.]+", words: ".+" };
const pattern = (words: string) =>
  words.split(/\{(\w+)\}/).map((part, at) => (at % 2 ? filled[part] : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("");
const workedOut = Object.entries(cases.words).filter(([name]) => !(name in ideasWords) && !(name in kitsOwn));
const said = cases.cases.flatMap((c) =>
  ["before-send", "came-back", "status", "news"].includes(c.do) && typeof c.expect["says"] === "string" ? [{ why: c.why, says: c.expect["says"], given: JSON.stringify(c.with) }] : [],
);

test("the words the rule holds, and those a kit fills in, are the words in the cases file", () => {
  for (const [name, words] of Object.entries(ideasWords)) assert.equal(cases.words[name], name === "tellMe" ? "Tell me on this {device}" : words, name);
  for (const [name, words] of Object.entries(kitsOwn)) assert.equal(cases.words[name], words, name);
});

test("a case expects every other sentence in the cases file, whole", () => {
  assert.ok(workedOut.length > 10);
  for (const [name, words] of workedOut) assert.ok(said.some(({ says }) => new RegExp(`(^|[.] )${pattern(words)}($| )`).test(says)), `${name}: no case expects ${JSON.stringify(words)}`);
});

test("what a case expects is made of the cases file's sentences and the app's own answers", () => {
  const sentences = Object.values(cases.words).sort((one, other) => other.length - one.length);
  for (const { why, says, given } of said) {
    const rest = sentences.reduce((left, words) => left.replace(new RegExp(pattern(words)), ""), says).trim();
    assert.ok(rest === "" || given.includes(JSON.stringify(rest).slice(1, -1)), `${why}: ${JSON.stringify(rest)} is in neither`);
  }
});
