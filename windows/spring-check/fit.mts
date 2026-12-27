// Reads the samples SpringCheck.exe took and says what WinUI means by a spring's `Period`.
// A spring of angular frequency ω that `Period` calls P oscillates in 2π/ω. So ω × P is 2π if P is one oscillation, and
// 1 if P is 1/ω. This fits ω to where the block was drawn and prints ω × P. WinUI's is 1/ω, though Microsoft's
// page says one oscillation, so this fails when a spring stops matching it, or when Ouro's own no longer takes its visual duration.
//
//   node windows/spring-check/fit.mts samples.json <the visual duration, in milliseconds>
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export type Reading = { name: string; periodMilliseconds: number; dampingRatio: number; from: number; to: number; samples: [number, number][] };
export type Fit = { omega: number; startMs: number; rms: number };

const OURS = "OuroTokens.Spring";
/** How far ω × Period may be from 1. The two meanings are a factor of 6.28 apart. Ouro's spring is over in about 0.4 s, which a runner draws in few frames, so it gets more room. */
const tolerance = (r: Reading) => (r.name === OURS ? 0.3 : 0.1);
/** How far the drawing may be from the spring while it moves, of 350 px travelled. It catches a film that is no such spring at all; the slow springs, not this, tell the two meanings apart. */
const MAX_RMS = 25;
/** A fit needs this many readings of a moving block. */
const MIN_MOVING = 5;

/** The film up to where the block has settled (within 3 px for good), so that a long rest doesn't hide a bad fit. */
function moving(r: Reading): Reading {
  const last = r.samples.findLastIndex(([, x]) => Math.abs(x - r.to) > 3);
  return { ...r, samples: r.samples.slice(0, last + 2) };
}

/** Where a spring released from rest is, `t` seconds on. Damping ratio below 1. */
export function springAt(from: number, to: number, omega: number, zeta: number, t: number): number {
  if (t <= 0) return from;
  const wd = omega * Math.sqrt(1 - zeta * zeta);
  return to + (from - to) * Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + ((zeta * omega) / wd) * Math.sin(wd * t));
}

const rmsOf = (r: Reading, omega: number, startMs: number) =>
  Math.sqrt(r.samples.reduce((sum, [ms, x]) => sum + (x - springAt(r.from, r.to, omega, r.dampingRatio, (ms - startMs) / 1000)) ** 2, 0) / r.samples.length);

/** The best start for one ω: the animation starts a few frames after the call, so each fit finds its own, up to 300 ms. */
export function fitStart(r: Reading, omega: number): Fit {
  let best: Fit = { omega, startMs: 0, rms: Infinity };
  for (let step = 10, low = 0, high = 300; step >= 0.1; step /= 10) {
    for (let start = low; start <= high; start += step) {
      const rms = rmsOf(r, omega, start);
      if (rms < best.rms) best = { omega, startMs: start, rms };
    }
    low = best.startMs - step;
    high = best.startMs + step;
  }
  return best;
}

/** The ω that fits best, searched from ω × P = 0.3 to 20 so that neither meaning is favoured. */
export function fitOmega(r: Reading): Fit {
  const seconds = r.periodMilliseconds / 1000;
  let best: Fit = { omega: 0, startMs: 0, rms: Infinity };
  let low = 0.3;
  let high = 20;
  for (let pass = 0; pass < 4; pass += 1) {
    const ratio = (high / low) ** (1 / 80);
    for (let i = 0; i <= 80; i += 1) {
      const fit = fitStart(r, (low * ratio ** i) / seconds);
      if (fit.rms < best.rms) best = fit;
    }
    low = (best.omega * seconds) / ratio;
    high = best.omega * seconds * ratio;
  }
  return best;
}

export function report(readings: Reading[]): string {
  const lines = ["| Spring | Period | Damping | Moving samples | ω × Period | Off by (rms) | Off if Period is 1/ω | Off if Period is 2π/ω |", "| --- | --- | --- | --- | --- | --- | --- | --- |"];
  for (const r of readings.map(moving)) {
    const seconds = r.periodMilliseconds / 1000;
    const fit = fitOmega(r);
    const px = (x: number) => `${x.toFixed(1)} px`;
    lines.push(`| ${r.name} | ${r.periodMilliseconds} ms | ${r.dampingRatio} | ${r.samples.length} | ${(fit.omega * seconds).toFixed(3)} | ${px(fit.rms)} | ${px(fitStart(r, 1 / seconds).rms)} | ${px(fitStart(r, (2 * Math.PI) / seconds).rms)} |`);
  }
  return lines.join("\n");
}

/** What is wrong with the readings, one line each: a film that can't be trusted, a spring that isn't 1/ω, Ouro's off its pace. */
export function problems(readings: Reading[], visualDurationMs: number): string[] {
  const out: string[] = [];
  if (!readings.some((r) => r.name === OURS)) out.push("Ouro's own spring wasn't filmed.");
  for (const r of readings.map(moving)) {
    const first = r.samples[0]?.[1];
    if (first === undefined || Math.abs(first - r.from) > 2) {
      out.push(`${r.name}: the film starts at ${first}, not ${r.from}, so it can't be judged.`);
      continue;
    }
    if (r.samples.length < MIN_MOVING) {
      out.push(`${r.name}: only ${r.samples.length} readings of it moving, too few to judge.`);
      continue;
    }
    const { omega, rms } = fitOmega(r);
    const product = (omega * r.periodMilliseconds) / 1000;
    if (rms > MAX_RMS) out.push(`${r.name}: no spring of damping ${r.dampingRatio} fits what was drawn (${rms.toFixed(1)} px off).`);
    if (Math.abs(product - 1) > tolerance(r)) out.push(`${r.name}: ω × Period is ${product.toFixed(3)}, not 1.`);
    const drawnMs = (2000 * Math.PI) / omega;
    if (r.name === OURS && Math.abs(drawnMs / visualDurationMs - 1) > tolerance(r)) out.push(`${r.name}: takes ${drawnMs.toFixed(0)} ms, not its visual duration of ${visualDurationMs} ms.`);
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const readings = JSON.parse(readFileSync(process.argv[2]!, "utf8")) as Reading[];
  const visualDurationMs = Number(process.argv[3]);
  if (!(visualDurationMs > 0)) throw new Error("Give the visual duration in milliseconds after the samples' path.");
  console.log(report(readings));
  const wrong = problems(readings, visualDurationMs);
  for (const line of wrong) console.log(`\n${line}`);
  if (wrong.length) process.exitCode = 1;
}
