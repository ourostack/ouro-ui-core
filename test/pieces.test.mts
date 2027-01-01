import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { pressAt, pressCaseDifferences, type PressCases } from "../src/press.mts";
import { settleSpring, springAt, springCaseDifferences, type SpringCases } from "../src/spring.mts";
import { hapticFor, hapticsCaseDifferences, type HapticsCases } from "../src/haptics.mts";
import { gestureWinner, gesturesCaseDifferences, runGesturesCase, type GesturesCases } from "../src/gestures.mts";

const read = async (piece: string) => JSON.parse(await readFile(new URL(`../standard/hx/${piece}.cases.json`, import.meta.url), "utf8"));
const press = await read("press") as PressCases;
const spring = await read("spring") as SpringCases;
const haptics = await read("haptics") as HapticsCases;
const gestures = await read("gestures") as GesturesCases;

for (const c of press.cases) test(`piece press/${c.id}: pass`, () => assert.deepEqual(pressCaseDifferences(c, press.tolerance), []));
for (const c of spring.cases) test(`piece spring/${c.id}: pass`, () => assert.deepEqual(springCaseDifferences(c, spring.tolerance), []));
for (const c of haptics.cases) test(`piece haptics/${c.id}: pass`, () => assert.deepEqual(hapticsCaseDifferences(c), []));
for (const c of gestures.cases) test(`piece gestures/${c.id}: pass`, () => assert.deepEqual(gesturesCaseDifferences(c, gestures.tolerance), []));

for (const [piece, vector] of Object.entries({ press, spring, haptics, gestures })) {
  test(`${piece} cases have unique stable ids and the rule runs without host APIs`, async () => {
    assert.equal(new Set(vector.cases.map((c) => c.id)).size, vector.cases.length);
    const source = await readFile(new URL(`../src/${piece}.mts`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /^(?:import|export)\b[^;]*?\bfrom\s+["']/m);
    const script = stripTypeScriptTypes(source).replace(/^export /gm, "");
    runInNewContext(`${script}\n${piece === "press" ? "pressAt" : piece === "spring" ? "settleSpring" : piece === "haptics" ? "hapticFor" : "runGesturesCase"}(input);`, {
      input: piece === "gestures" ? vector.cases[0] : vector.cases[0]!.with,
    });
  });
}

test("comparisons reject wrong kit observations, including nonfinite samples and changed states", () => {
  const p = press.cases[0]!;
  const s = spring.cases[0]!;
  const h = haptics.cases[0]!;
  const g = gestures.cases[0]!;
  assert.notDeepEqual(pressCaseDifferences(p, press.tolerance, { ...p.expect, scale: NaN }), []);
  assert.notDeepEqual(pressCaseDifferences(p, press.tolerance, { ...p.expect, settled: !p.expect.settled }), []);
  assert.notDeepEqual(springCaseDifferences(s, spring.tolerance, { ...s.expect, velocity: Infinity }), []);
  assert.notDeepEqual(springCaseDifferences(s, spring.tolerance, { ...s.expect, settled: !s.expect.settled }), []);
  assert.notDeepEqual(hapticsCaseDifferences(h, { feedback: "none", reason: "unavailable" }), []);
  assert.notDeepEqual(gesturesCaseDifferences(g, gestures.tolerance, { ...g.expect, winner: "gesture" }), []);
  assert.notDeepEqual(gesturesCaseDifferences(g, gestures.tolerance, { ...g.expect, complete: true }), []);
});

test("an interrupted press or release preserves the value currently on screen", () => {
  const arrived = pressAt({ from: 1, pressed: true, elapsed: 40 });
  assert.equal(pressAt({ from: arrived.scale, pressed: false, elapsed: 0 }).scale, arrived.scale);
  const released = pressAt({ from: arrived.scale, pressed: false, elapsed: 40 });
  assert.equal(pressAt({ from: released.scale, pressed: true, elapsed: 0 }).scale, released.scale);
});

test("spring velocity is the derivative of position, and splitting time keeps value and velocity", () => {
  for (const damping of [0.55, 0.8, 1]) {
    const input = { from: 40, to: 200, velocity: 0.9, response: 0.38, damping, elapsed: 100 };
    const state = springAt(input);
    const before = springAt({ ...input, elapsed: input.elapsed - 0.001 });
    const after = springAt({ ...input, elapsed: input.elapsed + 0.001 });
    assert.ok(Math.abs((after.value - before.value) / 0.002 - state.velocity) < 1e-8);
    const continued = springAt({ ...input, from: state.value, velocity: state.velocity, elapsed: 100 });
    const whole = springAt({ ...input, elapsed: 200 });
    assert.ok(Math.abs(continued.value - whole.value) < 1e-10);
    assert.ok(Math.abs(continued.velocity - whole.velocity) < 1e-10);
  }
});

test("spring parameter floors match web and damping above critical does not add overshoot", () => {
  const input = { from: 0, to: 100, velocity: 0, elapsed: 10 };
  assert.deepEqual(springAt({ ...input, response: 0, damping: 0 }), springAt({ ...input, response: 0.01, damping: 0.1 }));
  assert.deepEqual(springAt({ ...input, damping: 2 }), springAt({ ...input, damping: 1 }));
});

test("bad numeric input is refused rather than yielding a successful-looking sample", () => {
  assert.throws(() => pressAt({ from: NaN, pressed: true, elapsed: 0 }), RangeError);
  assert.throws(() => settleSpring({ from: 0, to: 1, velocity: 0, elapsed: -1, reduced: true }), RangeError);
  const c = gestures.cases[0]!;
  assert.throws(() => runGesturesCase({ with: { ...c.with, finger: [] } }), RangeError);
  assert.throws(() => runGesturesCase({ with: { ...c.with, lifts: [-1, 0, 0] } }), RangeError);
  assert.throws(() => runGesturesCase({ with: { ...c.with, completeAfter: 0 } }), RangeError);
});

test("scroll ownership stays given up, and a won gesture stays captured", () => {
  assert.equal(gestureWinner("x", 100, 0, "scroll"), "scroll");
  assert.equal(gestureWinner("x", 0, 100, "gesture"), "gesture");
});

test("disabled haptics are silent even when hardware is unavailable", () => {
  assert.deepEqual(hapticFor({ moment: "finished", changed: true, enabled: false, available: false }), { feedback: "none", reason: "disabled" });
});
