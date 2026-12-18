import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { readSet } from "../src/tokens.mts";

const root = new URL("../", import.meta.url);
const read = (path: string) => readFile(new URL(path, root), "utf8");

test("the motion and craft rules identify their coverage and use real tokens", async () => {
  const page = await read("standard/hx/motion-craft.md");
  const rows = [...page.matchAll(/^\| `(MC-\d+)` \| (.+) \| (.+) \|$/gm)];
  const required: Record<string, RegExp> = {
    "MC-01": /only to explain.*frequent/i,
    "MC-02": /never animate an instant keyboard action/i,
    "MC-03": /reduced-motion/i,
    "MC-04": /duration and easing.*tokens/i,
    "MC-05": /container carries its content/i,
    "MC-06": /1:1.*interrupting/i,
    "MC-07": /interruptible and reversible/i,
    "MC-08": /transforms and opacity only/i,
    "MC-09": /settles.*nothing moves/i,
    "MC-10": /bounds.*clipping/i,
    "MC-11": /chrome.*obscure/i,
    "MC-12": /loading, empty, error/i,
    "MC-13": /originating control and destination/i,
    "MC-14": /decoration.*common task/i,
    "MC-15": /input methods.*frame by frame/i,
    "MC-16": /without raising a ceiling|rather than raising a ceiling/i,
  };
  assert.equal(new Set(rows.map((row) => row[1])).size, rows.length, "rule ids must be unique");
  for (const [id, rule] of Object.entries(required)) {
    const row = rows.find((entry) => entry[1] === id);
    assert.ok(row, `${id} is missing`);
    assert.match(row[2]!, rule, `${id} is incomplete`);
  }
  // A check is a link to the file that holds it, pinned to a commit of the web kit; several are separated by commas, and what
  // they leave to a person follows "; review".
  const check = String.raw`\[[^\]]+\]\(https://github\.com/ourostack/ouro-ui/blob/[a-f0-9]{40}/[^)\s]+\)`;
  const coverage = new RegExp(`^(Review-only|${check}(, ${check})*(; review .+)?)$`);
  for (const [, id, , cell] of rows) assert.match(cell!, coverage, `${id}: name a verified check or review-only`);
  // Rules a pull request's checks hold on the web kit name those checks.
  for (const id of ["MC-03", "MC-05", "MC-06", "MC-09", "MC-10", "MC-11", "MC-13", "MC-14", "MC-15", "MC-16"]) {
    assert.notEqual(rows.find((row) => row[1] === id)?.[3], "Review-only", `${id}: name the checks that hold it`);
  }
  const tokens = await readSet();
  const mentioned = [...page.matchAll(/`(ouro\.(?:duration|ease|spring)\.[a-z-]+)`/g)].map((match) => match[1]!);
  assert.ok(mentioned.length >= 6);
  for (const token of mentioned) assert.ok(tokens.has(token), `${token} is not in tokens/ouro.tokens.json`);
});

test("builder skills point to the standard, checks, and a reproducible verification", async () => {
  for (const name of ["review-motion", "fix-layout-shift", "break-ui"]) {
    const skill = await read(`templates/skills/${name}/SKILL.md`);
    assert.match(skill, new RegExp(`^---\\nname: ${name}\\ndescription: .+\\n---\\n`));
    assert.match(skill, /standard\/hx\/motion-craft\.md/);
    assert.match(skill, /feel\/settled\.mts/);
    assert.match(skill, /## Verify/);
  }
});

test("the prior-art inventory dispositions every named source exactly once", async () => {
  const inventory = await read("standard/hx/motion-craft-prior-art.md");
  const rows = [...inventory.matchAll(/^\| `([^`]+)` \| \[source\]\([^)]+\) \| (Adapted|Skipped) \| (.+) \|$/gm)];
  const expected = [
    "animate", "animate-expo", "animation-performance", "animation-vocabulary", "apple-design", "ask-emil", "ask-sonner",
    "break-ui", "choreograph", "emil-design-eng", "find-animation-opportunities", "fix-layout-shift", "gestures",
    "improve-animations", "learn-taste", "mobile-native", "pick-ui-library", "prototype", "remove-animations",
    "review-animations", "write-swift", "performance-cheatsheet.md", "ui-cheatsheet.md",
  ];
  assert.deepEqual(rows.map((row) => row[1]).sort(), [...expected].sort());
  assert.equal(new Set(rows.map((row) => row[1])).size, expected.length, "each source must appear exactly once");
  assert.deepEqual(rows.filter((row) => row[2] === "Skipped").map((row) => row[1]), ["animate-expo"]);
  const destinations: Record<string, RegExp> = {
    "mobile-native": /ouro-ui\/pull\/5124/,
    prototype: /ouro-ui\/pull\/5125/,
    "write-swift": /ouro-ui-apple\/pull\/303/,
  };
  for (const [source, link] of Object.entries(destinations)) {
    const row = rows.find((entry) => entry[1] === source);
    assert.equal(row?.[2], "Adapted", `${source} must be adapted`);
    assert.match(row![3]!, link, `${source} must name its Ouro implementation`);
  }
  for (const [, source, disposition, detail] of rows) {
    assert.ok(detail!.length >= 70, `${source}: disposition needs a specific explanation`);
    if (disposition === "Adapted") assert.match(detail!, /MC-\d+|ouro\.(?:ease|duration)|templates\/skills\/|AGENTS\.md|Feel \[#51|ouro-ui(?:-apple)?\/pull\/\d+/);
  }
});

test("review-motion says which rules CI holds and which need a reviewer, as the standard's coverage does", async () => {
  const page = await read("standard/hx/motion-craft.md");
  const coverage = new Map([...page.matchAll(/^\| `(MC-\d+)` \| .+ \| (.+) \|$/gm)].map((row) => [row[1]!, row[2]!]));
  const skill = await read("templates/skills/review-motion/SKILL.md");
  const section = (heading: string) => {
    const start = skill.indexOf(`## ${heading}\n`);
    assert.ok(start >= 0, `the skill needs a "${heading}" section`);
    const end = skill.indexOf("\n## ", start + 1);
    return [...new Set([...skill.slice(start, end < 0 ? undefined : end).matchAll(/`(MC-\d+)`/g)].map((match) => match[1]!))];
  };
  const held = section("What CI holds");
  const judged = section("What needs your judgement");
  assert.deepEqual([...held, ...judged].sort(), [...coverage.keys()].sort(), "each rule is in exactly one of the two sections");
  for (const id of held) assert.notEqual(coverage.get(id), "Review-only", `${id} is listed as held by CI, but the standard names no check`);
  for (const [id, cell] of coverage) if (cell === "Review-only") assert.ok(judged.includes(id), `${id} is review-only, so a reviewer judges it`);
});

test("ask-ouro and use-ouro keep guidance grounded in core sources", async () => {
  for (const name of ["ask-ouro", "use-ouro"]) {
    const skill = await read(`templates/skills/${name}/SKILL.md`);
    assert.match(skill, new RegExp(`^---\\nname: ${name}\\ndescription: .+\\n---\\n`));
    assert.match(skill, /ouro-ui-core/);
    assert.match(skill, /## Verify/);
  }
});
