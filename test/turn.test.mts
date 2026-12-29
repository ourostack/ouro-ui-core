import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { TURN, angleOf, follow, grab, nearestStop, onTop, place, release, stopFor, turnCaseDifferences, type TurnCases } from "../src/turn.mts";

const cases = JSON.parse(await readFile(new URL("../standard/hx/turn.cases.json", import.meta.url), "utf8")) as TurnCases;

for (const c of cases.cases) test(`turn case: ${c.why}`, () => assert.deepEqual(turnCaseDifferences(c, cases.tolerance), []));

test("the wheel's feel stays the same", () => {
  assert.deepEqual(TURN, {
    friction: 0.18, fastest: 2400, slowest: 40, heldFor: 0.08, tapWithin: 8,
    spring: { response: 0.38, damping: 0.55 }, reducedFor: 0.15,
  });
});

test("a comparison that finds nothing wrong can still find something wrong", () => {
  const c = cases.cases.find((c) => c.do === "place")!;
  assert.notDeepEqual(turnCaseDifferences({ ...c, expect: { ...c.expect, x: 9 } }), []);
});

/** The shipped wheel steps the coast every 8 ms before taking the nearest stop. */
function shipped(rotation: number, speed: number, count: number): number {
  const dt = 0.008;
  let v = Math.max(-2400, Math.min(2400, speed));
  while (Math.abs(v) > 40) {
    rotation += v * dt;
    v *= 0.18 ** dt;
  }
  return rotation;
}

test("the exact coast stays within half a step of the shipped wheel, and agrees on stops away from a boundary", () => {
  let compared = 0;
  for (const count of [6, 8, 9, 12]) {
    for (let speed = -3000; speed <= 3000; speed += 37) {
      const from = (speed * 7) % 360;
      const { rest, stopsAt } = release({ rotation: from, speed, angle: 0, at: 0 }, 0, count);
      const step = 360 / count;
      const stepped = shipped(from, speed, count);
      const bound = Math.min(Math.abs(speed), 2400) * 0.008 / 2 + 0.2;
      assert.ok(Math.abs(stopsAt - stepped) <= bound, `${count} stops, ${speed} degrees a second`);
      const fromLine = Math.abs(stopsAt / step - Math.floor(stopsAt / step) - 0.5) * step;
      if (fromLine <= bound) continue;
      compared++;
      assert.equal(rest, nearestStop(stepped, count), `${count} stops, ${speed} degrees a second`);
    }
  }
  assert.ok(compared > 300, `${compared} compared`);
});

test("the same turn has the same speed however often the phone reports the finger", () => {
  const speeds = [60, 120, 240].map((hz) => {
    let turn = grab(0, 0, 0);
    for (let i = 1; i <= hz / 4; i++) turn = follow(turn, i * (300 / hz), i / hz);
    return turn.speed;
  });
  for (const speed of speeds) assert.ok(Math.abs(speed - speeds[0]!) < 1, speeds.join(", "));
});

test("a finger that rests before it lifts, or a person who asked for less motion, gets the nearest stop and no coast", () => {
  const turning = { rotation: 50, speed: 900, angle: 0, at: 1 };
  assert.equal(release(turning, 1 + TURN.heldFor + 0.01, 9).coastFor, 0);
  assert.deepEqual(release(turning, 1, 9, true), { rest: 40, stopsAt: 50, coastFor: 0 });
});

test("a tapped place turns to the top the short way, and what's on top is what was tapped", () => {
  for (let rotation = -720; rotation <= 720; rotation += 31) for (let index = 0; index < 9; index++) {
    const rest = stopFor(index, rotation, 9);
    assert.equal(onTop(rest, 9), index);
    assert.ok(Math.abs(rest - rotation) <= 180);
  }
});

test("a place and its angle agree, all the way round", () => {
  for (let i = 0; i < 8; i++) {
    const { x, y, angle } = place(i, 8);
    assert.ok(Math.abs((((angleOf(x, y) - angle) % 360) + 540) % 360 - 180) < 1e-9);
  }
});
