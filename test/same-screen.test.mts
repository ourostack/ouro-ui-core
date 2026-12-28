import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { nameProblems } from "../src/accessible-name.mts";
import { HX_COMPONENTS, HX_PLATFORMS } from "../src/hx-claims.mts";
import {
  BOX_EDGES,
  BOX_TOLERANCE,
  JOURNEY_KEYS,
  NATIVE_PLATFORMS,
  SCREEN_FIELDS,
  SCREEN_ROLES,
  SCREEN_STATES,
  compareScreens,
  describeDifference,
  farEdges,
  journeyProblems,
  pairNodes,
  readingProblems,
  sameScreenProblems,
  screenDifferences,
  type Box,
  type Journey,
  type JourneyComponent,
  type JudgedDifference,
  type AllowanceRef,
  type PlatformAllowances,
  type ScreenNode,
  type ScreenReading,
  type ScreenSteps,
} from "../src/same-screen.mts";

// Ouro HX's same-screen rule (standard/hx/same-screen.md): a native screen reads as its web version, by role, name,
// states, value, focus order, reading order and box, but for the differences its journey writes down.

const root = new URL("../", import.meta.url);
const cli = fileURLToPath(new URL("src/same-screen.mts", root));
interface SameScreenCase {
  why: string;
  web: ScreenSteps;
  native: ScreenSteps;
  allow?: PlatformAllowances;
  today?: string;
  differences: JudgedDifference[];
  unused?: AllowanceRef[];
}
const vector = JSON.parse(await readFile(new URL("standard/hx/same-screen.cases.json", root), "utf8")) as { version: string; tolerance: number; cases: SameScreenCase[] };
const journeys = new Map<string, Journey>();
for (const file of (await readdir(new URL("standard/hx/journeys/", root))).filter((f) => f.endsWith(".journey.json")).sort()) {
  journeys.set(file, JSON.parse(await readFile(new URL(`standard/hx/journeys/${file}`, root), "utf8")) as Journey);
}
const list = journeys.get("list.journey.json")!;
/** The list journey before any platform wrote a difference down, so these tests don't depend on what one allows. */
const none = () => ({ conventions: [], gaps: [] });
const plain: Journey = { ...list, platforms: { apple: none(), windows: none(), android: none() } };
const page = await readFile(new URL("standard/hx/same-screen.md", root), "utf8");

const at = (x: number, y: number, width: number, height: number): Box => ({ x, y, width, height });
const heading: ScreenNode = { role: "heading", name: "Recipes", box: at(16, 16, 132, 34) };
const newRecipe: ScreenNode = { role: "button", name: "New recipe", focus: 1, box: at(262, 14, 112, 40) };
const ribs: ScreenNode = { role: "button", name: "Braised short ribs", focus: 2, box: at(16, 98, 358, 64) };
const orzo: ScreenNode = { role: "button", name: "Lemon orzo", focus: 3, box: at(16, 162, 358, 64) };
const week: ScreenNode = { role: "group", name: "This week", box: at(16, 74, 358, 216) };
const reading = (platform: string, steps: ScreenSteps): ScreenReading => ({ journey: "list", version: list.version, platform, screen: { width: 390, height: 600 }, steps });

/** A journey with these steps and allowances, for checking a case's readings and allowances. */
const journeyOf = (steps: readonly string[], apple: PlatformAllowances = { conventions: [], gaps: [] }): Journey => ({
  name: "list",
  version: list.version,
  summary: "A person opens a list of recipes.",
  screen: list.screen,
  steps: steps.map((id, i) => (i ? { id, key: "Tab", person: "The focus ring moves." } : { id, person: "The list." })),
  platforms: { apple },
});

/**
 * A reading of the list journey shaped like a kit's: every step, with the new row and the focus ring where the journey's
 * steps put them. These tests write it by hand; web and Apple write theirs by running the journey.
 */
function listReading(platform: string): ScreenReading {
  const screen = (added: boolean, focused?: string): ScreenNode[] => {
    const rows = ["Braised short ribs", "Lemon orzo", "Miso soup", ...(added ? ["Untitled recipe"] : [])];
    const states = (name: string) => (name === focused ? { states: ["focused"] } : {});
    return [
      { ...heading },
      { role: "button", name: "New recipe", ...states("New recipe"), focus: 1, box: at(262, 14, 112, 40) },
      { role: "group", name: "This week", box: at(16, 74, 358, 24 + 64 * rows.length) },
      ...rows.map((name, i): ScreenNode => ({ role: "button", name, ...states(name), focus: i + 2, box: at(16, 98 + 64 * i, 358, 64) })),
    ];
  };
  return reading(platform, {
    open: screen(false),
    "tab-to-new-recipe": screen(false, "New recipe"),
    "add-a-recipe": screen(true, "New recipe"),
    "tab-to-first-recipe": screen(true, "Braised short ribs"),
    "tab-to-second-recipe": screen(true, "Lemon orzo"),
    "back-to-first-recipe": screen(true, "Braised short ribs"),
  });
}

test("every case in standard/hx/same-screen.cases.json gives its differences and its unused allowances, the vector every kit's copy of the comparison passes", () => {
  assert.ok(vector.cases.length >= 30);
  for (const c of vector.cases) assert.deepEqual(compareScreens(c.web, c.native, c.allow, c.today), { differences: c.differences, unused: c.unused ?? [] }, c.why);
});

test("the cases are a vector a kit can port: a version, the tolerance, a reason for each, readings and allowances a journey accepts, and every field and verdict shown", () => {
  assert.match(vector.version, /^\d+\.\d+\.\d+$/);
  assert.deepEqual(Object.keys(vector), ["version", "tolerance", "cases"]);
  assert.equal(vector.tolerance, BOX_TOLERANCE);
  for (const c of vector.cases) {
    assert.deepEqual(Object.keys(c).filter((k) => !["why", "web", "native", "allow", "today", "differences", "unused"].includes(k)), [], c.why);
    assert.ok(c.why.trim().endsWith("."), `${JSON.stringify(c.why)}: say why in a sentence`);
    assert.equal(c.today !== undefined, c.allow !== undefined, `${c.why}: a case with allowances says what day it is, and only such a case`);
    assert.equal(c.unused !== undefined, c.allow !== undefined, `${c.why}: a case with allowances lists the unused ones, and only such a case`);
    const steps = [...new Set([...Object.keys(c.web), ...Object.keys(c.native)])];
    assert.deepEqual(journeyProblems(journeyOf(steps, c.allow)), [], c.why);
    for (const [platform, steps] of [["web", c.web], ["apple", c.native]] as const) assert.deepEqual(readingProblems(journeyOf(Object.keys(steps)), reading(platform, steps)), [], c.why);
  }
  const all = vector.cases.flatMap((c) => c.differences);
  for (const f of SCREEN_FIELDS) assert.ok(all.some((d) => d.field === f), `no case shows ${f}`);
  assert.ok(vector.cases.some((c) => !c.differences.length), "a case where nothing differs");
  assert.ok(all.some((d) => d.allowedBy && "convention" in d.allowedBy), "a difference a convention allows");
  assert.ok(all.some((d) => d.allowedBy && "gap" in d.allowedBy), "a difference a gap allows");
  assert.ok(all.some((d) => d.endedGap !== undefined), "a difference whose gap has ended");
  assert.ok(vector.cases.some((c) => c.unused?.some((u) => "convention" in u)) && vector.cases.some((c) => c.unused?.some((u) => "gap" in u)), "an unused convention and an unused gap");
  for (const e of BOX_EDGES) assert.ok(all.some((d) => d.edges?.includes(e)), `no case moves the ${e} edge`);
});

test("nodes pair by meaning first, wherever they are, and then by place; touching isn't sharing a place, and of two equal places the first is chosen", () => {
  const save: ScreenNode = { role: "button", name: "Save", box: at(0, 0, 100, 40) };
  assert.deepEqual([...pairNodes([save], [{ ...save, box: at(300, 500, 100, 40) }])], [[0, 0]]);
  assert.deepEqual([...pairNodes([save], [{ ...save, name: "Keep", box: at(100, 0, 100, 40) }])], []);
  assert.deepEqual([...pairNodes([save], [{ ...save, name: "Keep" }, { ...save, name: "Store" }])], [[0, 0]]);
  assert.deepEqual([...pairNodes([save], [{ ...save, name: "Keep" }, { ...save, role: "text" }])], [[0, 1]]);
  const two = [save, { ...save, name: "Save as" }];
  assert.deepEqual([...pairNodes(two, [{ ...save, name: "Save as" }, save])], [[0, 1], [1, 0]], "a node paired by meaning isn't paired again by place");
});

test("a box differs only where an edge is more than BOX_TOLERANCE points from web's, with a hundredth of a point for rounding", () => {
  assert.equal(BOX_TOLERANCE, 2);
  assert.deepEqual(BOX_EDGES, ["left", "top", "right", "bottom"]);
  const box = at(10, 10, 100, 40);
  assert.deepEqual(farEdges(box, at(12, 8, 100, 40)), []);
  assert.deepEqual(farEdges(box, at(12.005, 10, 100, 40)), []);
  assert.deepEqual(farEdges(box, at(12.02, 10, 100, 40)), ["left", "right"]);
  assert.deepEqual(farEdges(box, at(10, 10, 100, 43)), ["bottom"]);
  assert.deepEqual(farEdges(box, at(4, 4, 112, 52)), ["left", "top", "right", "bottom"]);
});

test("each difference reads as a sentence, naming the node as web reads it", () => {
  const say = (web: ScreenSteps, native: ScreenSteps) => screenDifferences(web, native).map((d) => describeDifference(d, reading("web", web), reading("apple", native)));
  assert.deepEqual(say({ open: [heading], "tab-to-new-recipe": [heading] }, { open: [heading] }), ['Apple has no reading of step "tab-to-new-recipe", which web read.']);
  assert.deepEqual(say({ open: [heading] }, { open: [heading], "tab-to-new-recipe": [heading] }), ['Apple read a step "tab-to-new-recipe", which web didn\'t.']);
  assert.deepEqual(say({ open: [heading, newRecipe] }, { open: [heading] }), ['In step "open", Apple has no button "New recipe", which web has, 112 × 40 at (262, 14).']);
  assert.deepEqual(say({ open: [heading] }, { open: [heading, { role: "image", name: "Recipes", box: at(0, 0, 390, 60.5) }] }), ['In step "open", Apple has an image "Recipes", 390 × 60.5 at (0, 0), which web doesn\'t have.']);
  assert.deepEqual(say({ open: [ribs] }, { open: [{ ...ribs, role: "listitem" }] }), ['In step "open", the button "Braised short ribs" is a listitem on Apple.']);
  assert.deepEqual(say({ open: [newRecipe] }, { open: [{ ...newRecipe, name: "Add recipe" }] }), ['In step "open", the button "New recipe" is named "Add recipe" on Apple.']);
  assert.deepEqual(say({ open: [{ ...newRecipe, states: ["focused", "busy"] }] }, { open: [newRecipe] }), ['In step "open", the button "New recipe" reports [busy, focused] on web and [] on Apple.']);
  const search: ScreenNode = { role: "textbox", name: "Search recipes", value: "orzo", focus: 1, box: at(16, 60, 358, 40) };
  assert.deepEqual(say({ open: [search] }, { open: [{ ...search, value: "Orzo" }] }), ['In step "open", the textbox "Search recipes" holds "orzo" on web and "Orzo" on Apple.']);
  assert.deepEqual(say({ open: [search] }, { open: [{ ...search, value: "" }] }), ['In step "open", the textbox "Search recipes" holds "orzo" on web and nothing on Apple.']);
  assert.deepEqual(say({ open: [heading] }, { open: [{ ...heading, box: at(16, 16, 141.333, 34) }] }), ['In step "open", the heading "Recipes" is 132 × 34 at (16, 16) on web and 141.33 × 34 at (16, 16) on Apple, so its right edge is more than 2 points from web\'s.']);
  assert.deepEqual(say({ open: [heading] }, { open: [{ ...heading, box: at(10, 26, 132, 34) }] }), ['In step "open", the heading "Recipes" is 132 × 34 at (16, 16) on web and 132 × 34 at (10, 26) on Apple, so its left, top, right and bottom edges are more than 2 points from web\'s.']);
  const count: ScreenNode = { role: "text", name: "3 recipes", box: at(16, 52, 80, 18) };
  assert.deepEqual(say({ open: [heading, count, week] }, { open: [count, heading, week] }), [
    'In step "open", the heading "Recipes" comes first on web and after the text "3 recipes" on Apple.',
    'In step "open", the text "3 recipes" comes after the heading "Recipes" on web and first on Apple.',
    'In step "open", the group "This week" comes after the text "3 recipes" on web and after the heading "Recipes" on Apple.',
  ]);
  assert.deepEqual(say({ open: [newRecipe, ribs] }, { open: [{ ...newRecipe, focus: undefined }, { ...ribs, focus: 1 }] }), ['In step "open", the button "New recipe" is number 1 in web\'s focus order, and can\'t take focus on Apple.']);
  assert.deepEqual(say({ open: [week, newRecipe] }, { open: [{ ...week, focus: 1 }, { ...newRecipe, focus: 2 }] }), ['In step "open", the group "This week" can\'t take focus on web, and is number 1 in Apple\'s focus order.']);
  assert.deepEqual(say({ open: [newRecipe, ribs, orzo] }, { open: [newRecipe, { ...ribs, focus: 3 }, { ...orzo, focus: 2 }] }), [
    'In step "open", the button "Braised short ribs" comes after the button "New recipe" in web\'s focus order and after the button "Lemon orzo" in Apple\'s.',
    'In step "open", the button "Lemon orzo" comes after the button "Braised short ribs" in web\'s focus order and after the button "New recipe" in Apple\'s.',
  ]);
});

test("sameScreenProblems says each difference nothing allows, with its fix, and names a gap that has ended", () => {
  const web = reading("web", { open: [heading, newRecipe] });
  const apple = reading("apple", { open: [{ ...heading, box: at(16, 16, 141, 34) }, { ...newRecipe, name: "Add recipe" }] });
  const fix = "Fix: make Apple read as web does, or write the difference down in the journey's platforms.apple, as a convention with why or a gap with its issue and last day.";
  assert.deepEqual(sameScreenProblems(web, web), []);
  assert.deepEqual(sameScreenProblems(web, apple), [
    `In step "open", the heading "Recipes" is 132 × 34 at (16, 16) on web and 141 × 34 at (16, 16) on Apple, so its right edge is more than 2 points from web's. ${fix}`,
    `In step "open", the button "New recipe" is named "Add recipe" on Apple. ${fix}`,
  ]);
  const allow: PlatformAllowances = {
    conventions: [{ node: { role: "heading" }, field: "box", edges: ["right"], why: "The native kit sets headings in another font, so a heading's line ends in a different place." }],
    gaps: [{ node: { name: "New recipe" }, field: "name", why: "This test's Apple reading still says Add recipe.", until: "2027-01-31", issue: "https://example.com/issues/1" }],
  };
  assert.deepEqual(sameScreenProblems(web, apple, allow, "2027-01-31"), []);
  assert.deepEqual(sameScreenProblems(web, apple, allow, "2027-02-01"), [`In step "open", the button "New recipe" is named "Add recipe" on Apple. The gap that allowed it ended on 2027-01-31 (https://example.com/issues/1). ${fix}`]);
  assert.deepEqual(sameScreenProblems(web, reading("windows", { open: [heading] })), [`In step "open", Windows has no button "New recipe", which web has, 112 × 40 at (262, 14). Fix: make Windows read as web does, or write the difference down in the journey's platforms.windows, as a convention with why or a gap with its issue and last day.`]);
  assert.deepEqual(sameScreenProblems(web, reading("android", {})), ['Android has no reading of step "open", which web read. Fix: read the screen after every step of the journey, on both.']);
});

test("web's recorded reading of each journey beside it is one readingProblems accepts, read at the journey's size", async () => {
  const readings = (await readdir(new URL("standard/hx/journeys/", root))).filter((f) => f.endsWith(".web.json")).sort();
  assert.ok(readings.includes("list.web.json"));
  for (const file of readings) {
    const journey = journeys.get(file.replace(/\.web\.json$/, ".journey.json"));
    assert.ok(journey, `${file} reads no journey beside it`);
    const reading = JSON.parse(await readFile(new URL(`standard/hx/journeys/${file}`, root), "utf8"));
    assert.deepEqual(readingProblems(journey, reading), [], file);
    assert.equal(reading.platform, "web", file);
    assert.deepEqual(reading.screen, { width: journey.screen.width, height: journey.screen.height }, file);
  }
});

test("journeyProblems accepts the journeys, and says what's wrong with a malformed one and how to fix it", () => {
  assert.ok(journeys.size >= 1);
  for (const [file, journey] of journeys) {
    assert.deepEqual(journeyProblems(journey), [], file);
    assert.equal(file, `${journey.name}.journey.json`);
  }
  const broken = (change: (j: Record<string, any>) => void) => {
    const j = structuredClone(plain) as unknown as Record<string, any>;
    change(j);
    return journeyProblems(j);
  };
  assert.deepEqual(journeyProblems([]), ["The journey isn't a JSON object. Fix: write { name, version, summary, screen, steps, platforms }."]);
  assert.deepEqual(broken((j) => (j.name = "List")), ['The journey\'s name is "List". Fix: lowercase words joined by hyphens, such as "list".']);
  assert.deepEqual(broken((j) => (j.version = "1")), ['The journey\'s version is "1". Fix: semver, such as "1.0.0".']);
  assert.deepEqual(broken((j) => (j.screen.content = [])), ["The journey's screen holds nothing. Fix: list its components in screen.content, top to bottom."]);
  assert.deepEqual(broken((j) => (j.screen.content[0].slots.actions[0].colour = "red")), ['screen.content[0].slots.actions[0] has "colour", which a component doesn\'t. Fix: remove it.']);
  assert.deepEqual(broken((j) => (j.steps[0].key = "Tab")), ["steps[0] opens the screen, so it presses nothing. Fix: move the key or the press to a step of its own."]);
  assert.deepEqual(broken((j) => delete j.steps[1].key), ["steps[1] does nothing. Fix: give it one key or one press."]);
  assert.deepEqual(broken((j) => (j.steps[1].press = { role: "button", name: "New recipe" })), ["steps[1] presses a key and a node. Fix: give it one key or one press."]);
  assert.deepEqual(broken((j) => (j.steps[1].key = "Return")), [`steps[1]'s key is "Return". Fix: one of ${JOURNEY_KEYS.join(", ")}.`]);
  assert.deepEqual(broken((j) => (j.steps[2].id = "open")), ['steps[2]\'s id "open" is used twice. Fix: give each step its own id.']);
  assert.deepEqual(broken((j) => (j.steps[2].person = "")), ["steps[2] doesn't say what a person sees. Fix: say it in a sentence."]);
  assert.deepEqual(broken((j) => (j.platforms.web = { conventions: [], gaps: [] })), ["platforms.web isn't a native platform. Fix: one of apple, windows, android; web is what each is compared with."]);
  assert.deepEqual(broken((j) => (j.platforms.apple.conventions = [{ field: "box", why: "Fonts.", until: "2027-01-31" }])), ["platforms.apple.conventions[0] is a convention with until. Fix: a convention is meant and has no end; make it a gap if it's owed a fix."]);
  assert.deepEqual(broken((j) => (j.platforms.apple.conventions = [{ field: "step", why: "Fonts." }])), [`platforms.apple.conventions[0]'s field is "step". Fix: one of node, role, name, states, value, focus, order, box.`]);
  assert.deepEqual(broken((j) => (j.platforms.apple.conventions = [{ field: "name", edges: ["right"], why: "Fonts." }])), ['platforms.apple.conventions[0]\'s edges are ["right"]. Fix: only a box allowance lists edges, each of left, top, right, bottom once.']);
  assert.deepEqual(broken((j) => (j.platforms.apple.conventions = [{ step: "close", node: { role: "row" }, field: "box", why: "fonts" }])), [
    'platforms.apple.conventions[0]\'s step "close" isn\'t one of the journey\'s. Fix: name a step\'s id, or leave step out for every step.',
    `platforms.apple.conventions[0]'s node role "row" isn't a role. Fix: one of ${SCREEN_ROLES.join(", ")}.`,
    "platforms.apple.conventions[0] doesn't say why. Fix: say why in a sentence.",
  ]);
  assert.deepEqual(broken((j) => (j.platforms.apple.gaps = [{ field: "box", why: "Apple's fonts are off.", until: "2027-02-30", issue: "ouro-ui-apple#1" }])), [
    "platforms.apple.gaps[0] has no last day. Fix: give until as yyyy-mm-dd, the last day it allows the difference.",
    "platforms.apple.gaps[0] names no issue. Fix: link the issue that tracks its fix, as an https URL.",
  ]);
});

test("readingProblems says what's wrong with a kit's reading and how to fix it", () => {
  const good = listReading("apple");
  assert.deepEqual(readingProblems(list, good), []);
  assert.deepEqual(readingProblems(list, listReading("web")), []);
  const broken = (change: (r: Record<string, any>) => void) => {
    const r = structuredClone(good) as unknown as Record<string, any>;
    change(r);
    return readingProblems(list, r);
  };
  assert.deepEqual(readingProblems(list, "apple"), ["The reading isn't a JSON object. Fix: write { journey, version, platform, screen, steps }."]);
  assert.deepEqual(broken((r) => (r.journey = "settings")), ['The reading is of the journey "settings", not "list". Fix: compare readings of one journey.']);
  assert.deepEqual(broken((r) => (r.version = "0.9.0")), [`The reading ran version "0.9.0" of the journey, which is now ${list.version}. Fix: run the journey again and write its reading.`]);
  assert.deepEqual(broken((r) => (r.platform = "ios")), ['The reading\'s platform is "ios". Fix: one of web, apple, windows, android.']);
  assert.deepEqual(broken((r) => (r.screen = { width: 393, height: 600 })), ["The reading's screen is 393 × 600, and the journey's is 390 × 600. Fix: lay the screen out at the journey's size."]);
  assert.deepEqual(broken((r) => (r.screen = { width: 391.5, height: 600 })), []);
  assert.deepEqual(broken((r) => delete r.steps["add-a-recipe"]), ["The reading's steps are open, tab-to-new-recipe, tab-to-first-recipe, tab-to-second-recipe, back-to-first-recipe, and the journey's are open, tab-to-new-recipe, add-a-recipe, tab-to-first-recipe, tab-to-second-recipe, back-to-first-recipe. Fix: read the screen after every step, in the journey's order, keyed by the step's id."]);
  assert.deepEqual(broken((r) => (r.steps.open[0].children = [])), ['Step "open", node 0 has children. Fix: a reading is flat; list each node after the one before it in reading order.']);
  assert.deepEqual(broken((r) => (r.steps.open[0].role = "header")), [`Step "open", node 0's role is "header". Fix: map the platform's role to one of ${SCREEN_ROLES.join(", ")}.`]);
  assert.deepEqual(broken((r) => (r.steps.open[1].states = ["pressed"])), [`Step "open", node 1's states are ["pressed"]. Fix: list each that holds once, from ${SCREEN_STATES.join(", ")}.`]);
  assert.deepEqual(broken((r) => (r.steps.open[1].box = { x: 262, y: 14, width: -1, height: 40 })), ['Step "open", node 1\'s box isn\'t { x, y, width, height }. Fix: give its frame in points from the screen\'s top-left corner, with no negative size.']);
  assert.deepEqual(broken((r) => (r.steps.open[1].focus = 0)), ['Step "open", node 1\'s focus is 0. Fix: its place in the focus order, from 1, or no focus when Tab can\'t reach it.', 'Step "open"\'s focus order is [0, 2, 3, 4]. Fix: number the stops Tab reaches 1, 2, 3 and on, each once.']);
  assert.deepEqual(broken((r) => (r.steps.open[3].focus = 3)), ['Step "open"\'s focus order is [1, 3, 3, 4]. Fix: number the stops Tab reaches 1, 2, 3 and on, each once.']);
  assert.deepEqual(broken((r) => (r.steps.open[0].states = ["focused"])), []);
  assert.deepEqual(broken((r) => (r.steps["tab-to-new-recipe"][0].states = ["focused"])), ['Step "tab-to-new-recipe" has more than one focused node. Fix: mark only the node that has keyboard focus.']);
});

test("the list journey's screen is Ouro HX's components as their specs define them, with well-formed names, and Tab reaches each row", async () => {
  const problems: string[] = [];
  const names: string[] = [];
  const walk = async (c: JourneyComponent, where: string) => {
    if (!(HX_COMPONENTS as readonly string[]).includes(c.component)) return void problems.push(`${where}: ${c.component} isn't an Ouro HX component`);
    const spec = JSON.parse(await readFile(new URL(`standard/hx/components/${c.component}.spec.json`, root), "utf8")) as {
      properties: { name: string; type: string; values?: string[]; required?: boolean }[];
      slots: { name: string }[];
      events: { name: string }[];
    };
    for (const [name, value] of Object.entries(c.props ?? {})) {
      const p = spec.properties.find((q) => q.name === name);
      if (!p) problems.push(`${where}: ${c.component} has no property ${name}`);
      else if (p.type === "enum" ? !p.values?.includes(String(value)) : typeof value !== p.type) problems.push(`${where}: ${name} is ${JSON.stringify(value)}, not a ${p.type}${p.values ? ` of ${p.values.join(", ")}` : ""}`);
      else if (["label", "title"].includes(name)) names.push(String(value));
    }
    for (const p of spec.properties.filter((q) => q.required)) if (c.props?.[p.name] === undefined) problems.push(`${where}: ${c.component} needs ${p.name}`);
    for (const e of c.events ?? []) if (!spec.events.some((q) => q.name === e)) problems.push(`${where}: ${c.component} has no event ${e}`);
    for (const [slot, kids] of Object.entries(c.slots ?? {})) {
      if (!spec.slots.some((q) => q.name === slot)) problems.push(`${where}: ${c.component} has no slot ${slot}`);
      for (const [i, kid] of kids.entries()) await walk(kid, `${where}.slots.${slot}[${i}]`);
    }
  };
  for (const [i, c] of list.screen.content.entries()) await walk(c, `screen.content[${i}]`);
  assert.deepEqual(problems, []);
  assert.deepEqual(names, ["Recipes", "New recipe", "This week", "Braised short ribs", "Lemon orzo", "Miso soup"]);
  for (const name of names) assert.deepEqual(nameProblems(name), [], name);
  const rows = list.screen.content.find((c) => c.component === "item-group")?.slots?.items ?? [];
  assert.ok(rows.length >= 3 && rows.every((r) => r.events?.includes("press")), "every row is pressable, so Tab reaches it (item.spec.json: a row with a press handler is one button)");
  assert.deepEqual(list.steps.map((s) => s.key ?? null), [null, "Tab", "Enter", "Tab", "Tab", "Shift+Tab"]);
  assert.deepEqual(Object.keys(list.platforms), ["apple", "windows", "android"]);
});

test("the CLI exits 0 when nothing fails, 1 when a difference does, and 2 when the files can't be compared", async () => {
  const dir = await mkdtemp(join(tmpdir(), "same-screen-"));
  try {
    const write = async (name: string, value: unknown) => {
      const file = join(dir, name);
      await writeFile(file, typeof value === "string" ? value : JSON.stringify(value));
      return file;
    };
    const run = async (...args: string[]) => {
      try {
        const { stdout, stderr } = await promisify(execFile)(process.execPath, [cli, ...args]);
        return { code: 0, stdout, stderr };
      } catch (error) {
        const { code, stdout, stderr } = error as { code: number; stdout: string; stderr: string };
        return { code, stdout, stderr };
      }
    };
    const journey = await write("list.journey.json", plain);
    const web = await write("list.web.json", listReading("web"));
    const apple = await write("list.apple.json", listReading("apple"));
    assert.deepEqual(await run(journey, web, apple), { code: 0, stdout: "The list journey on Apple, against web: 0 differences fail, 0 are conventions, and 0 are gaps.\n", stderr: "" });

    const renamed = listReading("apple") as unknown as { steps: Record<string, ScreenNode[]> };
    renamed.steps["open"]![4] = { ...renamed.steps["open"]![4]!, name: "Lemon Orzo" };
    const renamedFile = await write("renamed.apple.json", renamed);
    const fails = 'In step "open", the button "Lemon orzo" is named "Lemon Orzo" on Apple.';
    const fix = "Fix: make Apple read as web does, or write the difference down in the journey's platforms.apple, as a convention with why or a gap with its issue and last day.";
    assert.deepEqual(await run(journey, web, renamedFile), { code: 1, stdout: `The list journey on Apple, against web: 1 difference fails, 0 are conventions, and 0 are gaps.\nFails: ${fails} ${fix}\n`, stderr: "" });

    const gap = { node: { name: "Lemon orzo" }, field: "name", why: "This test's Apple reading capitalizes every word of a title.", until: "2027-01-31", issue: "https://example.com/issues/1" };
    const convention = { field: "box", edges: ["right"], why: "The native kit sets text in another font, so a line of text ends in a different place." };
    const allowing = await write("allowing.journey.json", { ...list, platforms: { apple: { conventions: [convention], gaps: [gap] } } });
    assert.deepEqual(await run(allowing, web, renamedFile, "--today", "2027-01-31"), {
      code: 0,
      stdout: `The list journey on Apple, against web: 0 differences fail, 0 are conventions, and 1 is a gap.\nGap until 2027-01-31: ${fails} ${gap.why}\nUnused: platforms.apple.conventions[0] allowed nothing. Fix: remove it, or correct the step, node or field it names.\n`,
      stderr: "",
    });
    assert.deepEqual(await run(allowing, web, renamedFile, "--today", "2027-02-01"), {
      code: 1,
      stdout: `The list journey on Apple, against web: 1 difference fails, 0 are conventions, and 0 are gaps.\nFails: ${fails} The gap that allowed it ended on 2027-01-31 (${gap.issue}). ${fix}\nUnused: platforms.apple.conventions[0] allowed nothing. Fix: remove it, or correct the step, node or field it names.\nEnded: platforms.apple.gaps[0]'s last day was 2027-01-31. Fix: remove it, and fix what it allowed (${gap.issue}).\n`,
      stderr: "",
    });

    const usage = "Usage: node ouro-same-screen.mts <journey.json> <web reading.json> <native reading.json> [--today yyyy-mm-dd]";
    assert.deepEqual(await run(journey, web), { code: 2, stdout: "", stderr: `${usage}\nFix: pass the journey, web's reading and the native kit's reading.\n` });
    assert.deepEqual(await run(journey, web, apple, "--today", "2027-02-30"), { code: 2, stdout: "", stderr: `${usage}\nFix: pass the journey, web's reading and the native kit's reading, and --today as yyyy-mm-dd.\n` });
    const notJson = await write("broken.json", "{");
    const parsed = await run(journey, web, notJson);
    assert.equal(parsed.code, 2);
    assert.match(parsed.stderr, /broken\.json: .+\. Fix: pass a JSON file\.\n$/);
    assert.deepEqual(await run(journey, apple, web), { code: 2, stdout: "", stderr: `${apple}: it is "apple"'s reading. Fix: pass web's reading second.\n${web}: it is "web"'s reading. Fix: pass a native kit's reading third.\n` });
    const flat = listReading("apple") as unknown as { steps: Record<string, unknown[]> };
    flat.steps["open"]![0] = { ...heading, children: [] };
    assert.deepEqual(await run(journey, web, await write("nested.apple.json", flat)), { code: 2, stdout: "", stderr: `${join(dir, "nested.apple.json")}: Step "open", node 0 has children. Fix: a reading is flat; list each node after the one before it in reading order.\n` });
    assert.deepEqual(await run(await write("bad.journey.json", { ...plain, steps: [] }), web, apple), { code: 2, stdout: "", stderr: `${join(dir, "bad.journey.json")}: The journey has no steps. Fix: start with a step that opens the screen.\n` });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("the comparison imports nothing, so a kit can vendor it alone, and it runs only when run, not when imported", async () => {
  const source = await readFile(new URL("src/same-screen.mts", root), "utf8");
  assert.doesNotMatch(source, /^\s*import\b/m);
  assert.doesNotMatch(source, /\bfrom\s+["']/);
  assert.doesNotMatch(source, /\bimport\s*\(/);
  assert.equal(process.exitCode, undefined);
});

test("a reading's roles are the specs' agent roles, and the native platforms are Ouro HX's platforms but web", async () => {
  const schema = JSON.parse(await readFile(new URL("standard/hx/components/component.schema.json", root), "utf8")) as { properties: { cases: { items: { properties: { agent: { properties: { role: { enum: string[] } } } } } } } };
  assert.deepEqual(SCREEN_ROLES, schema.properties.cases.items.properties.agent.properties.role.enum);
  assert.deepEqual(NATIVE_PLATFORMS, HX_PLATFORMS.filter((p) => p !== "web"));
  assert.deepEqual(SCREEN_FIELDS.slice(0, 2), ["step", "node"]);
});

test("the rule's page names every field, role, state, edge and key, the tolerance, the cases, the journeys and the CLI", () => {
  for (const word of [...SCREEN_FIELDS, ...SCREEN_ROLES, ...SCREEN_STATES, ...BOX_EDGES, ...JOURNEY_KEYS]) assert.ok(page.includes(`\`${word}\``), `the page doesn't name ${word}`);
  assert.ok(page.includes(`${BOX_TOLERANCE} points`));
  assert.ok(page.includes("same-screen.cases.json"));
  for (const file of journeys.keys()) assert.ok(page.includes(file), `the page doesn't link ${file}`);
  assert.ok(page.includes("node ouro-same-screen.mts"));
});
