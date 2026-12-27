import assert from "node:assert/strict";
import { test } from "node:test";
import { fitOmega, problems, springAt, type Reading } from "../windows/spring-check/fit.mts";

/** A spring as the screen would show it: 60 frames a second, whole pixels, started 40 ms after the call. */
const drawn = (periodMilliseconds: number, dampingRatio: number, omega: number, name = "drawn"): Reading => ({
  name, periodMilliseconds, dampingRatio, from: 100, to: 450,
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

test("the spring check passes a spring of 1/ω and names what is wrong with any other film", () => {
  const ours = (periodMilliseconds: number, omega: number) => drawn(periodMilliseconds, 0.85, omega, "OuroTokens.Spring");
  assert.deepEqual(problems([ours(64, 1000 / 64)], 400), []);
  assert.match(problems([ours(400, 1000 / 400)], 400).join(), /takes 2513 ms, not its visual duration of 400 ms/);
  assert.match(problems([ours(400, 2000 * Math.PI / 400)], 400).join(), /ω × Period is 6\.28\d, not 1/);
  const stuck: Reading = { ...ours(64, 1), samples: [[0, 450], [16, 450]] };
  assert.match(problems([stuck], 400).join(), /starts at 450, not 100/);
  assert.match(problems([], 400).join(), /wasn't filmed/);
});
