// The shared press-scale rule. Sources and units: standard/hx/press.md.
// Kits own input and drawing; this module imports nothing.

export interface PressInput {
  /** The scale currently drawn, including when a transition is interrupted. */
  from: number;
  pressed: boolean;
  /** Milliseconds since this transition began. */
  elapsed: number;
  reduced?: boolean | undefined;
  disabled?: boolean | undefined;
}
export interface PressResult { scale: number; settled: boolean }
export interface PressCase { id: string; why: string; with: PressInput; expect: PressResult }
export interface PressCases { version: string; tolerance: number; cases: PressCase[] }

export const PRESS = Object.freeze({ scale: 0.97, duration: 160 });

/** The ease-out token's cubic-bezier(0.23, 1, 0.32, 1), solved for elapsed time, not curve parameter. */
function easeOut(time: number): number {
  let low = 0;
  let high = 1;
  for (let i = 0; i < 48; i++) {
    const t = (low + high) / 2;
    const x = 3 * (1 - t) ** 2 * t * 0.23 + 3 * (1 - t) * t ** 2 * 0.32 + t ** 3;
    if (x < time) low = t;
    else high = t;
  }
  return 1 - (1 - (low + high) / 2) ** 3;
}

/** Arrival and release take the same duration. Reduced motion and disabled controls never scale. */
export function pressAt({ from, pressed, elapsed, reduced = false, disabled = false }: PressInput): PressResult {
  if (!Number.isFinite(from) || from <= 0 || !Number.isFinite(elapsed) || elapsed < 0) {
    throw new RangeError("press needs a positive finite scale and nonnegative finite elapsed milliseconds");
  }
  if (reduced || disabled) return { scale: 1, settled: true };
  const to = pressed ? PRESS.scale : 1;
  if (from === to || elapsed >= PRESS.duration) return { scale: to, settled: true };
  if (elapsed === 0) return { scale: from, settled: false };
  return { scale: from + (to - from) * easeOut(elapsed / PRESS.duration), settled: false };
}

/** Pass a kit's observed result as `got`; omit it to check core's rule. */
export function pressCaseDifferences(c: PressCase, tolerance = 0.000001, got = pressAt(c.with)): string[] {
  const differences: string[] = [];
  if (!(Math.abs(got.scale - c.expect.scale) <= tolerance)) differences.push(`scale: ${got.scale} where the case says ${c.expect.scale}`);
  if (got.settled !== c.expect.settled) differences.push(`settled: ${got.settled} where the case says ${c.expect.settled}`);
  return differences;
}
