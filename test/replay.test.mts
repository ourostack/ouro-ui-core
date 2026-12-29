import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import { PRESS_ORIGINS } from "../src/actions.mts";
import type { ComponentSpec } from "../src/hx-specs.mts";
import { JOURNEY_KEYS } from "../src/same-screen.mts";
import { CLOSE_REASONS, INPUT_ORIGINS, REPLAY_KEYS, STATE_KEYS, inputWords, replayDifferences, replayLine, replayProblems, type BehaviourCase, type BehaviourStep, type FiredEvent, type ReplayDifference, type ReplayField, type ReplayTarget, type StepObservation } from "../src/replay.mts";

// Ouro HX's behaviour cases (standard/hx/behaviour.md): a spec's `behaviour` gives a start and inputs, each with its
// origin, and what must follow each; each kit replays them in its own toolkit and compares with src/replay.mts.

const root = new URL("../", import.meta.url);
const vector = JSON.parse(await readFile(new URL("standard/hx/replay.cases.json", root), "utf8")) as { version: string; cases: { why: string; steps: BehaviourStep[]; observed: StepObservation[]; differences: ReplayDifference[] }[] };
const page = await readFile(new URL("standard/hx/behaviour.md", root), "utf8");
const schema = JSON.parse(await readFile(new URL("standard/hx/components/component.schema.json", root), "utf8"));
const dir = new URL("standard/hx/components/", root);
const specs = (await Promise.all((await readdir(dir)).filter((n) => n.endsWith(".spec.json")).sort().map(async (n) => JSON.parse(await readFile(new URL(n, dir), "utf8"))))) as ComponentSpec[];
const FIELDS: readonly ReplayField[] = ["step", "state", "fires", "focus", "announce"];

test("every case in standard/hx/replay.cases.json gives its differences, the vector every kit's copy of the comparison passes", () => {
  assert.ok(vector.cases.length >= 25);
  for (const c of vector.cases) assert.deepEqual(replayDifferences(c, c.observed), c.differences, c.why);
});

test("the cases are a vector a kit can port: a version, a reason for each, steps a spec could hold, and every field and state shown", () => {
  assert.match(vector.version, /^\d+\.\d+\.\d+$/);
  assert.deepEqual(Object.keys(vector), ["version", "cases"]);
  const ajv = new Ajv2020({ strict: true, allowUnionTypes: true, allErrors: true });
  ajv.addSchema(schema);
  const validStep = ajv.getSchema(`${schema.$id}#/properties/behaviour/items/properties/steps/items`)!;
  for (const c of vector.cases) {
    assert.deepEqual(Object.keys(c), ["why", "steps", "observed", "differences"], c.why);
    assert.ok(c.why.trim().endsWith("."), `${JSON.stringify(c.why)}: say why in a sentence`);
    for (const s of c.steps) assert.ok(validStep(s), `${c.why}: ${JSON.stringify(validStep.errors)}`);
    for (const o of c.observed) assert.deepEqual(Object.keys(o), ["state", "fires", "focus", "announce"], c.why);
  }
  const all = vector.cases.flatMap((c) => c.differences);
  for (const f of FIELDS) assert.ok(all.some((d) => d.field === f), `no case shows ${f}`);
  for (const k of STATE_KEYS) assert.ok(all.some((d) => d.key === k), `no case shows the state ${k}`);
  assert.ok(vector.cases.some((c) => c.differences.length === 0), "a case where nothing differs");
});

test("the names every kit uses are core's: the origins are the action model's, the keys the same-screen journeys', and the keys, reasons and states are the schema's", () => {
  assert.deepEqual(INPUT_ORIGINS, PRESS_ORIGINS);
  assert.deepEqual(REPLAY_KEYS, JOURNEY_KEYS);
  const defs = schema.$defs;
  assert.deepEqual(defs.input.oneOf[0].properties.key.enum, REPLAY_KEYS);
  assert.deepEqual(defs.then.properties.fires.items.properties.reason.enum, CLOSE_REASONS);
  assert.deepEqual(defs.then.properties.fires.items.properties.origin.enum, INPUT_ORIGINS);
  assert.deepEqual(Object.keys(defs.state.properties), STATE_KEYS);
  assert.deepEqual(defs.input.oneOf.map((i: { properties: { origin: { const: string } } }) => i.properties.origin.const), ["keyboard", "pointer", "pointer", "assistive-technology", "assistive-technology"]);
});

test("replayProblems says each difference with the input it followed, what was observed, what the case wants, and the fix", () => {
  const wifi = { role: "checkbox", name: "Wi-Fi" };
  const steps: BehaviourStep[] = [{ input: { origin: "keyboard", key: "Space" }, then: { state: { checked: true }, fires: [{ event: "change", value: true }], focus: wifi, announce: [] } }];
  const ok: StepObservation = { state: { checked: true }, fires: [{ event: "change", value: true }], focus: wifi, announce: [] };
  assert.deepEqual(replayProblems({ steps }, [ok]), []);
  const after = "After step 1 (Space on the keyboard)";
  const say = (o: Partial<StepObservation>) => replayProblems({ steps }, [{ ...ok, ...o }]);
  assert.deepEqual(say({ state: { checked: false } }), [`${after}, an agent reads checked false, where the case wants checked true. Fix: make the input change what the component reports to assistive technology as the spec says.`]);
  assert.deepEqual(say({ state: {} }), [`${after}, an agent reads no checked, where the case wants checked true. Fix: make the input change what the component reports to assistive technology as the spec says.`]);
  assert.deepEqual(say({ fires: [{ event: "press", origin: "keyboard" }, { event: "change", value: true }] }), [`${after}, the app hears press with origin "keyboard", then change with value true, where the case wants change with value true. Fix: report exactly these events to the app, in order, with what each carries.`]);
  assert.deepEqual(say({ fires: [] }), [`${after}, the app hears nothing, where the case wants change with value true. Fix: report exactly these events to the app, in order, with what each carries.`]);
  assert.deepEqual(say({ focus: null }), [`${after}, focus is on nothing, where the case wants the checkbox "Wi-Fi". Fix: move focus as the spec's accessibility.keyboard says (claims focus.order and focus.returns).`]);
  assert.deepEqual(say({ focus: { slot: "options", name: "Main" } }), [`${after}, focus is on "Main" in slot options, where the case wants the checkbox "Wi-Fi". Fix: move focus as the spec's accessibility.keyboard says (claims focus.order and focus.returns).`]);
  assert.deepEqual(say({ announce: ["Wi-Fi", "on"] }), [`${after}, it announced "Wi-Fi", then "on", where the case wants nothing. Fix: announce a panel's title and description as it opens, and otherwise only what the case says.`]);
  assert.deepEqual(replayProblems({ steps }, []), ["Step 1 (Space on the keyboard) has no observation. Fix: replay every step of the case, in order, and observe after each."]);
  assert.deepEqual(replayProblems({ steps }, [ok, ok]), ["Step 2 was observed, but the case has 1 step. Fix: replay only the case's steps."]);
});

test("an input reads as words, whatever its origin and target", () => {
  assert.equal(inputWords({ origin: "keyboard", key: "Shift+Tab" }), "Shift+Tab on the keyboard");
  assert.equal(inputWords({ origin: "pointer", press: { role: "button", name: "Close" } }), 'a pointer press on the button "Close"');
  assert.equal(inputWords({ origin: "pointer", press: "outside" }), "a pointer press outside the component");
  assert.equal(inputWords({ origin: "pointer", drag: { target: { slot: "content" }, direction: "down", distance: 0.8, durationMs: 200, scroll: "top" } }), "a touch drag down in slot content");
  assert.equal(inputWords({ origin: "assistive-technology", press: { slot: "options", name: "Main" } }), 'an assistive-technology press on "Main" in slot options');
  assert.equal(inputWords({ origin: "assistive-technology", press: { slot: "content" } }), "an assistive-technology press on the first stop in slot content");
  assert.equal(inputWords({ origin: "assistive-technology", dismiss: true }), "an assistive-technology dismiss");
});

test("replayLine is the line each kit prints for the cross-kit grid: pass, or FAIL with the first problem and how many more", () => {
  assert.equal(replayLine("switch", "pointer-turns-it-off", []), "behaviour switch/pointer-turns-it-off: pass");
  assert.equal(replayLine("dialog", "outside-press-closes-it", ["One."]), "behaviour dialog/outside-press-closes-it: FAIL: One.");
  assert.equal(replayLine("dialog", "outside-press-closes-it", ["One.", "Two.", "Three."]), "behaviour dialog/outside-press-closes-it: FAIL: One. (2 more)");
  for (const line of [replayLine("select", "keys-choose-an-option", []), replayLine("select", "keys-choose-an-option", ["One."])]) assert.match(line, /^behaviour ([a-z][a-z-]*)\/([a-z][a-z0-9-]*): (pass|FAIL)\b/);
});

// A reference model of Button, Switch, Select, Dialog and Sheet, written from each spec's accessibility.keyboard and the ARIA
// Authoring Practices' patterns. It replays a case as a kit does and observes what a kit reads, so every behaviour case
// replaying clean on it shows the cases agree with the specs and with each other. Kits replay on their own components.

interface Faults {
  /** Focus stays where it was when a panel closes. */
  keepsFocus?: boolean;
  /** A panel opens without announcing its title and description. */
  silent?: boolean;
  /** A switch reports its press beside its change. */
  reportsPress?: boolean;
}

const is = (a: ReplayTarget | "outside" | null | undefined, b: ReplayTarget): boolean => {
  if (!a || a === "outside") return false;
  if ("slot" in a || "slot" in b) return "slot" in a && "slot" in b && a.slot === b.slot && a.name === b.name;
  return a.role === b.role && a.name === b.name;
};

function model(spec: ComponentSpec, b: BehaviourCase, faults: Faults = {}): StepObservation[] {
  const c = spec.cases.find((x) => x.id === b.start.case)!;
  const top: ReplayTarget = { role: c.agent.role, name: c.agent.name };
  const words = (c.slots?.["options"] ?? "").split(", ").filter(Boolean);
  const option = (name: string): ReplayTarget => ({ slot: "options", name });
  let checked = c.props["checked"] === true;
  let chosen = words.find((w) => w.toLowerCase() === c.props["value"]);
  let expanded = false;
  let open = b.start.state?.open ?? true;
  let highlight = 0;
  let focus: ReplayTarget | null = b.start.focus ?? null;
  const out: StepObservation[] = [];
  for (const { input } of b.steps) {
    const fires: FiredEvent[] = [];
    const announce: string[] = [];
    const key = "key" in input ? input.key : undefined;
    // What the input activates: a press's target, or what has focus when Enter or Space goes to it.
    const target = "press" in input ? input.press : key === "Enter" || key === "Space" ? focus : null;
    const close = (reason: string) => {
      open = false;
      fires.push({ event: "close", reason });
      if (!faults.keepsFocus) focus = b.start.opener ?? null;
    };
    const choose = (index: number) => {
      expanded = false;
      focus = top;
      if (words[index] === chosen) return;
      chosen = words[index];
      fires.push({ event: "change", value: chosen!.toLowerCase() });
    };
    if (spec.name === "switch" && is(target, top) && key !== "Enter") {
      checked = !checked;
      if (faults.reportsPress) fires.push({ event: "press", origin: input.origin });
      fires.push({ event: "change", value: checked });
    } else if (spec.name === "button" && is(target, top)) {
      fires.push({ event: "press", origin: input.origin });
    } else if (spec.name === "select" && !expanded && (is(target, top) || (key === "ArrowDown" && is(focus, top)))) {
      expanded = true;
      highlight = Math.max(0, words.indexOf(chosen ?? ""));
      focus = option(words[highlight]!);
    } else if (spec.name === "select" && expanded) {
      if (key === "ArrowDown" || key === "ArrowUp") {
        highlight = Math.min(words.length - 1, Math.max(0, highlight + (key === "ArrowDown" ? 1 : -1)));
        focus = option(words[highlight]!);
      } else if (key === "Enter") choose(highlight);
      else if (key === "Escape") {
        expanded = false;
        focus = top;
      } else if (target && target !== "outside" && "slot" in target) choose(words.indexOf(target.name!));
    } else if ((spec.name === "dialog" || spec.name === "sheet") && !open && b.start.opener && is(target, b.start.opener)) {
      open = true;
      focus = c.focusOrder[0] ?? null;
      if (!faults.silent) announce.push(...[c.props["title"], c.props["description"]].filter((w): w is string => typeof w === "string"));
    } else if ((spec.name === "dialog" || spec.name === "sheet") && open) {
      const stops = c.focusOrder;
      const at = stops.findIndex((s) => is(focus, s));
      if (spec.name === "sheet" && "drag" in input && input.drag.target.slot === "content") close("drag");
      else if (key === "Escape" || "dismiss" in input) close("escape");
      else if (key === "Tab" || key === "Shift+Tab") focus = stops[(at + (key === "Tab" ? 1 : stops.length - 1)) % stops.length]!;
      else if (target === "outside") {
        if (c.props["closeOnOutsidePress"] !== false) close("outside-press");
      } else if (is(target, { role: "button", name: String(c.props["closeLabel"] ?? "Close") })) close("close-button");
    }
    out.push({ state: { checked, expanded, open, ...(chosen === undefined ? {} : { value: chosen }) }, fires, focus, announce });
  }
  return out;
}

test("every behaviour case replays clean on the reference model, so the cases agree with the specs and with each other", () => {
  const replayed = specs.filter((s) => s.behaviour);
  assert.deepEqual(replayed.map((s) => s.name), ["button", "dialog", "select", "sheet", "switch"]);
  for (const spec of replayed) for (const b of spec.behaviour!) assert.deepEqual(replayProblems(b, model(spec, b)), [], `${spec.name}/${b.id}`);
});

test("a kit whose component misbehaves gets each problem named, and a FAIL line for the grid", () => {
  const dialog = specs.find((s) => s.name === "dialog")!;
  const escape = dialog.behaviour!.find((b) => b.id === "escape-closes-it-and-focus-returns")!;
  const problems = replayProblems(escape, model(dialog, escape, { keepsFocus: true, silent: true }));
  assert.deepEqual(problems, [
    `After step 1 (Enter on the keyboard), it announced nothing, where the case wants "Edit recipe", then "Change the name or steps.". Fix: announce a panel's title and description as it opens, and otherwise only what the case says.`,
    `After step 2 (Escape on the keyboard), focus is on the first stop in slot content, where the case wants the button "Edit". Fix: move focus as the spec's accessibility.keyboard says (claims focus.order and focus.returns).`,
  ]);
  assert.equal(replayLine("dialog", escape.id, problems), `behaviour dialog/escape-closes-it-and-focus-returns: FAIL: ${problems[0]} (1 more)`);

  const toggle = specs.find((s) => s.name === "switch")!;
  const space = toggle.behaviour!.find((b) => b.id === "space-turns-it-on-and-off")!;
  assert.deepEqual(replayDifferences(space, model(toggle, space, { reportsPress: true })), [{ step: 1, field: "fires" }, { step: 2, field: "fires" }]);

  const sheet = specs.find((s) => s.name === "sheet")!;
  const drag = sheet.behaviour!.find((b) => b.id === "drag-scrollable-body-closes-it")!;
  const observed = model(sheet, drag);
  assert.deepEqual(replayDifferences(drag, []), [{ step: 1, field: "step" }]);
  assert.deepEqual(replayDifferences(drag, [{ ...observed[0]!, fires: [] }]), [{ step: 1, field: "fires" }]);
  assert.deepEqual(replayDifferences(drag, [{ ...observed[0]!, fires: [...observed[0]!.fires, ...observed[0]!.fires] }]), [{ step: 1, field: "fires" }]);
});

test("the comparison imports nothing, so a kit or an app can vendor it alone", async () => {
  const source = await readFile(new URL("src/replay.mts", root), "utf8");
  assert.doesNotMatch(source, /^\s*import\b/m);
  assert.doesNotMatch(source, /\bfrom\s+["']/);
});

test("the page names every origin, key, close reason, state and field, the line a kit prints, and the cases' file", () => {
  for (const name of [...INPUT_ORIGINS, ...REPLAY_KEYS, ...CLOSE_REASONS, ...STATE_KEYS, ...FIELDS]) assert.ok(page.includes(`\`${name}\``), `the page doesn't name ${name}`);
  assert.ok(page.includes("`behaviour <spec>/<case id>: pass`"));
  assert.ok(page.includes("replay.cases.json"));
  for (const spec of specs.filter((s) => s.behaviour)) for (const b of spec.behaviour!) assert.ok(page.includes(`\`${b.id}\``), `the page doesn't list ${spec.name}'s ${b.id}`);
});
