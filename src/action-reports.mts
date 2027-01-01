// The shared report of what somebody did, whether it worked and how long it took. The rule in words: standard/hx/action-reports.md.
// Kits own the clock, the place an app plugs in and the wrapper. This module imports nothing.

/** How an action ended. `cancelled` is one that started and was then stopped. */
export type ReportOutcome = "worked" | "failed" | "cancelled";
export interface ActionReport {
  action: string;
  outcome: ReportOutcome;
  /** Whole milliseconds from the press to the result. */
  ms: number;
  /** Which version the person saw. Both are there, or neither. */
  experiment?: string;
  version?: string;
}
export interface ReportTry { experiment: string; version: string }

// No `$`: in some languages it also matches before a final line break.
const NAME = /^[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*(?![\s\S])/;

/** The name as it is reported: itself when it is a short code name, or else `other`. */
export function reportName(name: string): string {
  return name.length <= 40 && NAME.test(name) && !/[0-9]{3}/.test(name) ? name : "other";
}

/** How an Ouro Action's own outcome is reported, or null while it has no result to report. */
export function outcomeOfState(state: string): ReportOutcome | null {
  if (state === "done") return "worked";
  // Some kits' outcomes also say that the person or the app stopped it.
  if (state === "cancelled" || state === "declined") return "cancelled";
  if (state === "queued" || state === "planned" || state === "needs-human") return null;
  return "failed";
}

/** How a wrapped function ends. `{ state }` is an Ouro Action's outcome, returned. */
export type ReportEnding = "returns" | "says-no" | "throws" | "times-out" | "stopped" | { state: string };
export type ReportStep =
  | { do: "plug"; as: string; fails?: boolean | undefined }
  | { do: "unplug"; as: string }
  | { do: "wait"; ms: number }
  | { do: "start"; as: string; name: string; tried?: ReportTry | undefined }
  | { do: "finish"; as: string; outcome: ReportOutcome }
  | { do: "run"; name: string; tried?: ReportTry | undefined; takes: number; ends: ReportEnding };
export interface ReportObservation {
  /** What each plugged-in function received, in order, by its `as`. One that `fails` is left out. */
  heard: Record<string, ActionReport[]>;
  /** What each `run` gave back, in order: the function's own result or error, or `changed` for anything else. */
  gaveBack: ("result" | "error" | "changed")[];
}
export type ActionReportsCase =
  | { id: string; why: string; do: "name"; with: { name: string }; expect: string }
  | { id: string; why: string; do: "state"; with: { state: string }; expect: ReportOutcome | null }
  | { id: string; why: string; do: "replay"; with: { steps: ReportStep[] }; expect: ReportObservation };
export interface ActionReportsCases { version: string; cases: ActionReportsCase[] }

function outcomeOfEnding(ends: ReportEnding): ReportOutcome | null {
  if (typeof ends === "object") return outcomeOfState(ends.state);
  return ends === "returns" ? "worked" : ends === "stopped" ? "cancelled" : "failed";
}

// A model of a kit, with a clock that moves only when a case says so.
function replay(steps: readonly ReportStep[]): ReportObservation {
  let now = 0;
  const heard: Record<string, ActionReport[]> = {};
  const plugged = new Map<string, boolean>();
  const started = new Map<string, (outcome: ReportOutcome) => void>();
  const gaveBack: ReportObservation["gaveBack"] = [];
  const begin = (name: string, tried?: ReportTry) => {
    const from = now;
    const named = { action: reportName(name), ...(tried && { experiment: reportName(tried.experiment), version: reportName(tried.version) }) };
    let finished = false;
    return (outcome: ReportOutcome) => {
      if (finished) return;
      finished = true;
      for (const [as, fails] of plugged) if (!fails) heard[as]!.push({ ...named, outcome, ms: Math.round(now - from) });
    };
  };
  for (const step of steps) {
    switch (step.do) {
      case "plug":
        plugged.set(step.as, step.fails === true);
        if (!step.fails) heard[step.as] ??= [];
        break;
      case "unplug":
        plugged.delete(step.as);
        break;
      case "wait":
        now += step.ms;
        break;
      case "start":
        started.set(step.as, begin(step.name, step.tried));
        break;
      case "finish": {
        const finish = started.get(step.as);
        if (!finish) throw new RangeError(`nothing started as "${step.as}"`);
        finish(step.outcome);
        break;
      }
      case "run": {
        const finish = begin(step.name, step.tried);
        now += step.takes;
        const outcome = outcomeOfEnding(step.ends);
        if (outcome) finish(outcome);
        gaveBack.push(step.ends === "throws" || step.ends === "times-out" || step.ends === "stopped" ? "error" : "result");
        break;
      }
    }
  }
  return { heard, gaveBack };
}

/** What core's own model gives for a case. */
export function runActionReportsCase(c: ActionReportsCase): ActionReportsCase["expect"] {
  return c.do === "name" ? reportName(c.with.name) : c.do === "state" ? outcomeOfState(c.with.state) : replay(c.with.steps);
}

const show = (value: unknown) => JSON.stringify(value) ?? "nothing";

/**
 * What a kit gave for a case, compared with what the case says. `late` is how many milliseconds over the case's
 * `ms` a report may be, for a kit whose clock can't be held; part of one counts as a whole one, because `ms` is rounded. It may never be under.
 */
export function actionReportsCaseDifferences(c: ActionReportsCase, got: unknown, late = 0): string[] {
  if (c.do !== "replay") return got === c.expect ? [] : [`${show(got)} where the case says ${show(c.expect)}`];
  const differences: string[] = [];
  const { heard, gaveBack } = (got ?? {}) as Partial<ReportObservation>;
  if (show(gaveBack) !== show(c.expect.gaveBack)) differences.push(`gaveBack: ${show(gaveBack)} where the case says ${show(c.expect.gaveBack)}`);
  if (!heard) return [...differences, `heard: nothing where the case says ${show(c.expect.heard)}`];
  for (const as of new Set([...Object.keys(c.expect.heard), ...Object.keys(heard)])) {
    const want = c.expect.heard[as];
    const reports = heard[as];
    if (!want || !reports || want.length !== reports.length) {
      differences.push(`heard.${as}: ${show(reports)} where the case says ${show(want)}`);
      continue;
    }
    want.forEach((report, i) => {
      const other = reports[i] as unknown as Record<string, unknown>;
      const expected = report as unknown as Record<string, unknown>;
      // Every field counts, so a kit that adds one of its own is told.
      for (const field of new Set([...Object.keys(expected), ...Object.keys(other)])) {
        const a = other[field];
        const same = field === "ms" ? Number.isInteger(a) && (a as number) >= report.ms && (a as number) <= report.ms + Math.ceil(late) : a === expected[field];
        if (!same) differences.push(`heard.${as}[${i}].${field}: ${show(a)} where the case says ${show(expected[field])}`);
      }
    });
  }
  return differences;
}
