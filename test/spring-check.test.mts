import assert from "node:assert/strict";
import { test } from "node:test";
import { fitOmega, springAt, type Reading } from "../windows/spring-check/fit.mts";

/** A spring as the screen would show it: 60 frames a second, whole pixels, started 40 ms after the call. */
const drawn = (periodMilliseconds: number, dampingRatio: number, omega: number): Reading => ({
  name: "drawn", periodMilliseconds, dampingRatio, from: 100, to: 450,
  samples: Array.from({ length: 360 }, (_, i) => {
    const ms = (i * 1000) / 60;
    return [ms, Math.round(springAt(100, 450, omega, dampingRatio, (ms - 40) / 1000))];
  }),
});

test("the spring check finds either meaning of Period from what is drawn", () => {
  for (const [period, damping] of [[400, 0.2], [200, 0.5], [400, 0.85]] as const) {
    for (const meaning of [1, 2 * Math.PI]) {
      const seconds = period / 1000;
      const found = fitOmega(drawn(period, damping, meaning / seconds)).omega * seconds;
      assert.ok(Math.abs(found / meaning - 1) < 0.02, `${period} ms, damping ${damping}: found ${found}, drawn ${meaning}`);
    }
  }
});
