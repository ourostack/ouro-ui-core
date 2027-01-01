// The shared spring sample and settling rule. Sources and units: standard/hx/spring.md.
// Kits own frame scheduling and drawing; this module imports nothing.

export interface SpringInput {
  /** Positions in points, velocity in points per millisecond, elapsed time in milliseconds. */
  from: number;
  to: number;
  velocity: number;
  elapsed: number;
  /** One undamped oscillation, in seconds: 2π/ω, not time to rest. */
  response?: number | undefined;
  damping?: number | undefined;
  reduced?: boolean | undefined;
}
export interface SpringState { value: number; velocity: number }
export interface SpringResult extends SpringState { settled: boolean }
export interface SpringCase { id: string; why: string; with: SpringInput; expect: SpringResult }
export interface SpringCases { version: string; tolerance: number; cases: SpringCase[] }

export const SPRING = Object.freeze({ response: 0.3, damping: 1, restDistance: 0.5, restVelocity: 0.01 });

/** The exact sample before applying the rest thresholds. Any time can be sampled independently. */
export function springAt({ from, to, velocity, elapsed, response = SPRING.response, damping = SPRING.damping }: SpringInput): SpringState {
  if (![from, to, velocity, elapsed, response, damping].every(Number.isFinite) || elapsed < 0) {
    throw new RangeError("spring needs finite positions, velocity, response and damping, and nonnegative finite elapsed milliseconds");
  }
  const zeta = Math.max(0.1, Math.min(1, damping));
  const omega = 2 * Math.PI / Math.max(0.01, response);
  const seconds = elapsed / 1000;
  const speed = velocity * 1000;
  const offset = from - to;
  const decay = Math.exp(-zeta * omega * seconds);
  if (zeta === 1) {
    const rate = speed + omega * offset;
    const position = offset + rate * seconds;
    return { value: to + position * decay, velocity: (rate - omega * position) * decay / 1000 };
  }
  const damped = omega * Math.sqrt(1 - zeta * zeta);
  const sine = (speed + zeta * omega * offset) / damped;
  const cos = Math.cos(damped * seconds);
  const sin = Math.sin(damped * seconds);
  return {
    value: to + decay * (offset * cos + sine * sin),
    velocity: decay * ((sine * damped - zeta * omega * offset) * cos - (offset * damped + zeta * omega * sine) * sin) / 1000,
  };
}

/** A reduced-motion settle jumps to the target. Rest requires both strict thresholds, then snaps exactly. */
export function settleSpring(input: SpringInput): SpringResult {
  const state = springAt(input);
  if (input.reduced || (Math.abs(state.value - input.to) < SPRING.restDistance && Math.abs(state.velocity) < SPRING.restVelocity)) {
    return { value: input.to, velocity: 0, settled: true };
  }
  return { ...state, settled: false };
}

/** Pass a kit's observed result as `got`; omit it to check core's rule. */
export function springCaseDifferences(c: SpringCase, tolerance = 0.000001, got = settleSpring(c.with)): string[] {
  const differences: string[] = [];
  for (const name of ["value", "velocity"] as const) {
    if (!(Math.abs(got[name] - c.expect[name]) <= tolerance)) differences.push(`${name}: ${got[name]} where the case says ${c.expect[name]}`);
  }
  if (got.settled !== c.expect.settled) differences.push(`settled: ${got.settled} where the case says ${c.expect.settled}`);
  return differences;
}
