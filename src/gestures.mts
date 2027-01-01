// One-axis gesture ownership and release. Sources and units: standard/hx/gestures.md.
// Kits own input capture, scroll boundaries and drawing; this module imports nothing.

export type GestureWinner = "pending" | "gesture" | "scroll";
/** [milliseconds, x points, y points], relative to any fixed coordinate origin. */
export type GestureReport = [number, number, number];
export interface GestureInput {
  axis: "x" | "y";
  /** The sign of travel that completes the action: right/down is 1, left/up is -1. */
  direction: 1 | -1;
  /** The component's distance to complete, in points. */
  completeAfter: number;
  /** First report lands; later reports move. */
  finger: GestureReport[];
  lifts: GestureReport;
  cancelled?: boolean | undefined;
}
export interface GestureResult { winner: GestureWinner; delta: number; velocity: number; complete: boolean }
export interface GesturesCase { id: string; why: string; with: GestureInput; expect: GestureResult }
export interface GesturesCases { version: string; tolerance: number; cases: GesturesCase[] }

export const GESTURE = Object.freeze({ threshold: 10, flickVelocity: 0.11, velocityWindow: 100 });

/** Decide once. A cross-axis tie goes to scrolling, and neither winner can later be stolen. */
export function gestureWinner(axis: "x" | "y", x: number, y: number, current: GestureWinner = "pending"): GestureWinner {
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new RangeError("gesture needs finite movement in points");
  if (current !== "pending") return current;
  const along = Math.abs(axis === "x" ? x : y);
  const cross = Math.abs(axis === "x" ? y : x);
  if (along < GESTURE.threshold && cross < GESTURE.threshold) return "pending";
  return cross >= along ? "scroll" : "gesture";
}

/** A flick's sign wins over distance, including a flick back. Cancellation always returns to the starting state. */
export function gestureCompletes(delta: number, velocity: number, direction: 1 | -1, completeAfter: number, cancelled = false): boolean {
  if (![delta, velocity, completeAfter].every(Number.isFinite) || completeAfter <= 0 || (direction !== 1 && direction !== -1)) {
    throw new RangeError("gesture needs finite movement and velocity, a positive finite completion distance and direction 1 or -1");
  }
  if (cancelled) return false;
  return Math.abs(velocity) >= GESTURE.flickVelocity ? velocity * direction > 0 : delta * direction >= completeAfter;
}

/** Replay physical reports, including the time a finger rested before lifting. Velocity is points per millisecond. */
export function runGesturesCase({ with: input }: Pick<GesturesCase, "with">): GestureResult {
  const { axis, finger, lifts, direction, completeAfter, cancelled = false } = input;
  if (axis !== "x" && axis !== "y") throw new RangeError("gesture needs axis x or y");
  if (!finger.length) throw new RangeError("gesture needs a landing report");
  const reports = [...finger, lifts];
  for (let i = 0; i < reports.length; i++) {
    const report = reports[i]!;
    if (report.length !== 3 || !report.every(Number.isFinite) || report[0] < 0 || (i > 0 && report[0] < reports[i - 1]![0])) {
      throw new RangeError("gesture reports need finite coordinates and nonnegative, nondecreasing milliseconds");
    }
  }
  const start = finger[0]!;
  let winner: GestureWinner = "pending";
  for (const [, x, y] of finger.slice(1)) winner = gestureWinner(axis, x - start[1], y - start[2], winner);
  const coordinate = axis === "x" ? 1 : 2;
  const delta = lifts[coordinate] - start[coordinate];
  const first = finger.find((report) => lifts[0] - report[0] <= GESTURE.velocityWindow);
  const span = first ? lifts[0] - first[0] : 0;
  const velocity = first && span > 0 ? (lifts[coordinate] - first[coordinate]) / span : 0;
  const completes = gestureCompletes(delta, velocity, direction, completeAfter, cancelled);
  return { winner, delta, velocity, complete: winner === "gesture" && completes };
}

/** Pass a kit's observed result as `got`; omit it to check core's rule. */
export function gesturesCaseDifferences(c: GesturesCase, tolerance = 0.000001, got = runGesturesCase(c)): string[] {
  const differences: string[] = [];
  for (const name of ["delta", "velocity"] as const) {
    if (!(Math.abs(got[name] - c.expect[name]) <= tolerance)) differences.push(`${name}: ${got[name]} where the case says ${c.expect[name]}`);
  }
  for (const name of ["winner", "complete"] as const) {
    if (got[name] !== c.expect[name]) differences.push(`${name}: ${got[name]} where the case says ${c.expect[name]}`);
  }
  return differences;
}
