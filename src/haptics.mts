// The shared named-moment rule, not a hardware driver. Sources: standard/hx/haptics.md.
// Kits report capability and own playback; this module imports nothing.

export type HapticMoment = "selected" | "checked" | "stepped" | "turned" | "started" | "finished" | "warned" | "failed" | "touch" | "move" | "cancel";
export type HapticFeedback = "none" | "selection" | "light" | "medium" | "success" | "warning" | "error";
export interface HapticInput {
  moment: HapticMoment;
  /** The named moment happened or its trigger changed; not another report of the same state. */
  changed: boolean;
  enabled: boolean;
  available: boolean;
  /** Reduced motion does not disable haptics; `enabled` is the separate preference. */
  reduced?: boolean | undefined;
}
export interface HapticResult {
  feedback: HapticFeedback;
  reason: "requested" | "disabled" | "unavailable" | "unchanged" | "no-feedback";
}
export interface HapticsCase { id: string; why: string; with: HapticInput; expect: HapticResult }
export interface HapticsCases { version: string; cases: HapticsCase[] }

const feedbacks: Record<HapticMoment, HapticFeedback> = {
  selected: "selection", checked: "selection", stepped: "selection",
  turned: "light", started: "medium", finished: "success", warned: "warning", failed: "error",
  touch: "none", move: "none", cancel: "none",
};

/** A request is not proof that hardware played it. No pulse pattern is substituted for unavailable hardware. */
export function hapticFor({ moment, changed, enabled, available }: HapticInput): HapticResult {
  if (!Object.hasOwn(feedbacks, moment)) throw new RangeError("haptics needs a known named moment");
  if (!enabled) return { feedback: "none", reason: "disabled" };
  if (!available) return { feedback: "none", reason: "unavailable" };
  if (!changed) return { feedback: "none", reason: "unchanged" };
  const feedback = feedbacks[moment];
  return { feedback, reason: feedback === "none" ? "no-feedback" : "requested" };
}

/** Pass a kit's observed result as `got`; omit it to check core's rule. */
export function hapticsCaseDifferences(c: HapticsCase, got = hapticFor(c.with)): string[] {
  return (["feedback", "reason"] as const)
    .filter((name) => got[name] !== c.expect[name])
    .map((name) => `${name}: ${got[name]} where the case says ${c.expect[name]}`);
}
