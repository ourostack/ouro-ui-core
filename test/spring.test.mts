import assert from "node:assert/strict";
import { test } from "node:test";
import { layered, resolve } from "../src/tokens.mts";
import { fitOmega } from "../windows/spring-check/fit.mts";

// #261: the description said the web curve drew the native 400 ms spring, and it draws a 480 ms one.
test("the web's --ouro-ease-spring is the spring its tokens' description says it is", async () => {
  const raw = await layered();
  const base = await resolve(raw);
  const ms = (id: string) => (base.get(id)!.light as { value: number }).value;
  const curve = raw.get("ouro.ease.spring")!.$value as string;
  const points = curve.slice("linear(".length, -1).split(",").map(Number);
  assert.ok(points.length > 10 && points.every(Number.isFinite), curve);
  const total = ms("ouro.spring.duration");
  const fit = fitOmega({
    name: "--ouro-ease-spring", periodMilliseconds: 100, dampingRatio: 1 - (base.get("ouro.spring.bounce")!.light as number), from: 0, to: 1,
    samples: points.map((x, i) => [(i * total) / (points.length - 1), x]),
  });
  assert.ok(fit.rms < 0.002, `the curve isn't a spring of that bounce: ${fit.rms} off`);
  assert.ok(Math.abs(fit.startMs) < 1, `the curve starts ${fit.startMs} ms late`);
  const drawn = (2000 * Math.PI) / fit.omega;
  const said = Number(/--ouro-ease-spring is slower, a (\d+) ms spring/.exec(raw.get("ouro.spring.visual-duration")!.$description!)?.[1]);
  assert.ok(Math.abs(drawn - said) < 5, `the curve is a ${drawn.toFixed(1)} ms spring, and the description says ${said}`);
});
