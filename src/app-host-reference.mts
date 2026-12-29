import {
  APP_HOST_VERSION,
  messageProblems,
  replyProblems,
  replyTreeProblems,
  type Job,
  type JobError,
  type JobResults,
  type Json,
  type Message,
  type NormalReply,
  type Reply,
  type Timestamp,
  type UnknownJob,
  type UnsupportedVersionReply,
  stringifyAppHostJson,
} from "./app-host.mts";
import { type ComposedNode } from "./composed.mts";
import { screenCatalog, screenEventProblems, type ScreenCatalog, type ScreenEventMessage, type ScreenPart } from "./screen.mts";

// The executable, deliberately small account of the app-host decision. This is a test oracle, not a kit runtime:
// it owns no clock, storage, lock, process or screen and performs none of the work it describes.

export const APP_HOST_REFERENCE_VERSION = "1.0.0";
export const REFERENCE_PROTOCOL_VERSION = APP_HOST_VERSION;
export const BRAIN_REPLY_TIMEOUT_MS = 10_000;
export const REPEATED_FAILURE_WINDOW_MS = 60_000;
export const REFERENCE_RULES = [
  "serialized-messages",
  "queued-message-order",
  "store-lock-conflict",
  "wait-and-resume-unchanged",
  "restart-after-store-change",
  "inbox-write-before-delete",
  "job-answer-once",
  "cancel-waiting-answer",
  "timeout-drops-late-result",
  "unknown-job-unsupported",
  "wake-replaced",
  "wake-cleared",
  "wake-after-sleep",
  "closing-writes-and-finish",
  "closing-cancels-open-jobs",
  "version-update-required",
  "web-brain-restart-generation",
  "phone-fault-fallback",
  "persistent-failure-count",
  "foreground-only-watchdog",
  "lossless-timestamps",
  "event-checked-in-turn",
  "event-checked-against-what-was-drawn",
  "event-held-while-waiting",
  "event-handed-back-when-brain-stops",
  "last-words-of-a-gone-field-once",
  "bad-tree-not-drawn-jobs-run",
  "focus-and-say-need-their-screen",
] as const;
export type ReferenceRule = (typeof REFERENCE_RULES)[number];
export type ReferencePlatform = "web" | "phone";
export type ReferenceError = JobError;
export type ReferenceJson = Json;
export type ReferenceJob = Job | UnknownJob;
export type ReferenceMessage = Message;
export type ReferenceAnswer = Extract<Message, { type: "answer" }>["result"];
export type ReferenceReply = (Omit<NormalReply, "jobs"> & { jobs?: ReferenceJob[] }) | UnsupportedVersionReply;
export interface ReferenceInboxEntry {
  id: string;
  value: Json;
}

export const step = stepReferenceHost;
export interface ReferenceOpenJob {
  job: ReferenceJob;
  generation: number;
  state: "running" | "answer-waiting" | "answer-delivered" | "complete" | "discarded";
  answer?: ReferenceAnswer;
  errandId?: string;
}
export type ReferenceEventMessage = Extract<Message, { type: "event" }>;
/** An event waiting its turn, with the tree that was on the screen when the person acted, just as the app sent it. */
export interface ReferenceQueuedEvent {
  type: "queued-event";
  message: ReferenceEventMessage;
  drawn: ComposedNode;
}
export interface ReferenceHost {
  catalog: ScreenCatalog;
  /** The newest tree that passed its check: what is on the screen, and what events are checked against. */
  tree: ComposedNode | null;
  /** Fields that have gone and have sent their last words. */
  lastWords: string[];
  platform: ReferencePlatform;
  phase: "new" | "running" | "background" | "waiting" | "closing" | "stopped" | "fallback";
  lock: "held" | "released" | "waiting";
  lockPurpose: "initial" | "foreground" | "background" | null;
  inForeground: boolean;
  backgroundWork: boolean;
  capabilities: string[];
  revision: number;
  loadedRevision: number | null;
  pendingStart: Extract<Message, { type: "start" }> | null;
  queue: (Message | ReferenceQueuedEvent)[];
  active: Message | null;
  activeMilliseconds: number;
  jobs: ReferenceOpenJob[];
  wakeAt: Timestamp | null;
  inbox: ReferenceInboxEntry[];
  deliveredErrand: string | null;
  errandWrites: string[];
  errandCommitted: boolean;
  errandFailedPaths: string[];
  closingJobs: string[];
  backgroundJobs: string[];
  generation: number;
  failures: Timestamp[];
  lastNow: Timestamp;
}

export type ReferenceInput =
  | { type: "open"; platform: ReferencePlatform; now: Timestamp; lock: "acquired" | "busy"; revision: number; start: Extract<Message, { type: "start" }>; errand?: ReferenceInboxEntry; failureHistory?: Timestamp[] }
  | { type: "lock-acquired"; now: Timestamp; revision: number; start: Extract<Message, { type: "start" }> }
  | { type: "message"; message: Exclude<Message, { type: "start" | "answer" | "event" }> }
  | { type: "event"; message: ReferenceEventMessage; drawn: ComposedNode }
  | { type: "reply"; reply: ReferenceReply; now: Timestamp }
  | { type: "version-mismatch"; now: Timestamp; otherVersion: number }
  | { type: "job-result"; id: string; generation: number; answer: ReferenceAnswer; now: Timestamp }
  | { type: "job-timeout"; id: string; generation: number; now: Timestamp }
  | { type: "inbox-arrived"; entry: ReferenceInboxEntry; now: Timestamp }
  | { type: "brain-fault"; now: Timestamp; start?: Extract<Message, { type: "start" }> }
  | { type: "clock"; now: Timestamp; start?: Extract<Message, { type: "start" }> };

export type ReferenceEffect =
  | { type: "lock"; action: "acquire" | "release" | "wait" }
  | { type: "inbox"; action: "append" | "delete"; entry: ReferenceInboxEntry }
  | { type: "send"; message: Message; generation: number }
  | { type: "draw"; tree: ComposedNode }
  | { type: "focus"; id: string }
  | { type: "say"; words: string }
  // The event won't reach the brain, so its part stops waiting: a switch follows the tree, and sent words go back in their box.
  | { type: "refuse-event"; id: string; event: string }
  | { type: "start-job"; job: ReferenceJob; generation: number }
  | { type: "cancel-job"; id: string; generation: number }
  | { type: "fallback"; reason: "store-in-use" | "version" | "brain-stopped" | "repeated-failure" }
  | { type: "offer-takeover"; errand: ReferenceInboxEntry | null; action: "ask-current-host-to-release" }
  | { type: "restart"; generation: number }
  | { type: "drop-brain"; generation: number }
  | { type: "persist-failures"; failures: Timestamp[] }
  | { type: "report"; reason: string };
export type ReferenceVisibleEffect = ReferenceEffect extends infer Effect
  ? Effect extends { generation: number } ? Omit<Effect, "generation"> : Effect
  : never;
export interface ReferenceStep {
  host: ReferenceHost;
  effects: ReferenceEffect[];
}
export interface ReferenceExpected {
  effects: ReferenceVisibleEffect[];
  state?: Partial<Pick<ReferenceHost,
    "phase" | "lock" | "lockPurpose" | "inForeground" | "backgroundWork" | "revision" | "loadedRevision" |
    "active" | "jobs" | "wakeAt" | "inbox" | "deliveredErrand" | "errandWrites" | "errandCommitted" | "errandFailedPaths" | "tree" | "lastWords" |
    "closingJobs" | "backgroundJobs" | "generation" | "failures" | "activeMilliseconds">>;
}
export interface ReferenceCaseStep {
  input: ReferenceInput;
  expect: ReferenceExpected;
}
export interface ReferenceCase {
  id: string;
  description: string;
  covers: ReferenceRule[];
  initial: { platform: ReferencePlatform; failureHistory?: Timestamp[] };
  steps: ReferenceCaseStep[];
}
export interface ReferenceCases {
  version: string;
  /** The app's own screen parts, for `screenCatalog`, that the cases' trees use beside Ouro's. */
  parts?: Record<string, ScreenPart>;
  cases: ReferenceCase[];
}
export interface ReferenceReplayStep {
  caseId: string;
  index: number;
  actual: ReferenceStep;
}
export type ReferenceTransition = (host: ReferenceHost, input: ReferenceInput) => ReferenceStep;

const clone = <T,>(value: T): T => structuredClone(value);
const isFileWrite = (job: ReferenceJob): boolean => job.kind === "file-write";
const nowOf = (input: ReferenceInput): Timestamp => {
  switch (input.type) {
    case "message":
    case "event": return input.message.now;
    default: return input.now;
  }
};
const asBigInt = (value: Timestamp): bigint => typeof value === "bigint" ? value : BigInt(value);
const same = (left: unknown, right: unknown): boolean =>
  stringifyAppHostJson(left as Json) === stringifyAppHostJson(right as Json);
export function referenceVisibleEffects(effects: ReferenceEffect[]): ReferenceVisibleEffect[] {
  return effects.map((effect) => {
    if ("generation" in effect) {
      const { generation: _generation, ...visible } = effect;
      return visible as ReferenceVisibleEffect;
    }
    return effect;
  });
}
const findJob = (host: ReferenceHost, id: string, generation?: number) =>
  host.jobs.find((item) => item.job.id === id && (generation === undefined || item.generation === generation));
const asAnswerMessage = (id: string, result: ReferenceAnswer, now: Timestamp): Message => ({
  v: REFERENCE_PROTOCOL_VERSION,
  now,
  type: "answer",
  id,
  result,
});

export function createReferenceHost(platform: ReferencePlatform, failureHistory: Timestamp[] = [], catalog: ScreenCatalog = screenCatalog()): ReferenceHost {
  return {
    catalog, tree: null, lastWords: [],
    platform, phase: "new", lock: "released", lockPurpose: null,
    inForeground: true, backgroundWork: false, revision: 0, loadedRevision: null, pendingStart: null,
    capabilities: [], queue: [], active: null, activeMilliseconds: 0, jobs: [], wakeAt: null, inbox: [],
    deliveredErrand: null, errandWrites: [], errandCommitted: false, errandFailedPaths: [], closingJobs: [], backgroundJobs: [],
    generation: 0, failures: [...failureHistory], lastNow: 0,
  };
}

/** Validate the protocol payloads carried by a reference-driver input. */
export function referenceInputProblems(input: ReferenceInput, host?: ReferenceHost): string[] {
  switch (input.type) {
    case "open":
    case "lock-acquired":
      return messageProblems(input.start);
    case "brain-fault":
      return input.start ? messageProblems(input.start) : [];
    case "message":
    case "event":
      return messageProblems(input.message);
    case "reply":
      return replyProblems(input.reply);
    case "job-result":
      return messageProblems(
        asAnswerMessage(input.id, input.answer, input.now),
        findJob(host ?? createReferenceHost("web"), input.id, input.generation)?.job as Job | undefined,
      );
    case "job-timeout":
      return messageProblems(
        asAnswerMessage(input.id, { ok: false, error: "timed-out" }, input.now),
        findJob(host ?? createReferenceHost("web"), input.id, input.generation)?.job as Job | undefined,
      );
    case "inbox-arrived":
      return [];
    case "version-mismatch":
      return Number.isSafeInteger(input.otherVersion) && input.otherVersion > 0 ? [] : ["otherVersion: expected a positive safe integer"];
    case "clock":
      return [];
  }
}

export function createStart(now: Timestamp, seed: string, link: string | null = null): Extract<Message, { type: "start" }> {
  return {
    v: REFERENCE_PROTOCOL_VERSION, now, type: "start", capabilities: [], link, seed,
    device: { timeZone: "UTC", language: "en", network: "online", textSize: 1, reducedMotion: false },
  };
}

const pushAnswer = (host: ReferenceHost, id: string, result: ReferenceAnswer, now: Timestamp): void => {
  host.queue.push(asAnswerMessage(id, result, now));
};

const removeQueuedAnswer = (host: ReferenceHost, id: string): void => {
  host.queue = host.queue.filter((message) => message.type !== "answer" || message.id !== id);
};

const acknowledgeErrand = (host: ReferenceHost, effects: ReferenceEffect[], noWriteRequired = false): void => {
  if (host.deliveredErrand === null || (!host.errandCommitted && !noWriteRequired) ||
      host.errandWrites.length > 0 || host.errandFailedPaths.length > 0) return;
  const entry = host.inbox.find((item) => item.id === host.deliveredErrand);
  if (entry) {
    host.inbox = host.inbox.filter((item) => item.id !== entry.id);
    effects.push({ type: "inbox", action: "delete", entry });
  }
  host.deliveredErrand = null;
  host.errandCommitted = false;
  host.errandFailedPaths = [];
};

const hasOutstandingWrite = (host: ReferenceHost): boolean =>
  host.jobs.some((item) => item.job.kind === "file-write" && item.state === "running");

const finishLifecycle = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  if (host.phase === "background" && host.backgroundWork && !hasOutstandingWrite(host) &&
      host.deliveredErrand === null && host.active === null) {
    host.backgroundWork = false;
    host.backgroundJobs = [];
    if (!host.inForeground) {
      if (host.lock === "held") effects.push({ type: "lock", action: "release" });
      host.lock = "released";
    }
  }
  if (host.phase === "closing" && host.closingJobs.every((id) => {
    const item = findJob(host, id);
    return !item || item.state === "complete" || item.state === "discarded";
  })) {
    host.phase = "stopped";
    host.active = null;
    host.queue = [];
    host.lock = "released";
    effects.push({ type: "drop-brain", generation: host.generation });
    effects.push({ type: "lock", action: "release" });
  }
};

const canSendInBackground = (host: ReferenceHost, message: Message): boolean =>
  message.type === "start" || message.type === "wake" ||
  (message.type === "life" && message.state === "closing") ||
  message.type === "errand" ||
  (message.type === "answer" && (() => {
    const job = findJob(host, message.id, host.generation);
    return job?.job.kind === "file-write" || job?.errandId === host.deliveredErrand;
  })());

const refusal = (message: ReferenceEventMessage): ReferenceEffect => ({ type: "refuse-event", id: message.id, event: message.event });

const holds = (node: ComposedNode, id: string): boolean => node.id === id || node.children.some((child) => holds(child, id));

const eventCounts = (host: ReferenceHost, { message, drawn }: ReferenceQueuedEvent): boolean => {
  if (host.tree === null) return false;
  const { v: _v, now: _now, type: _type, ...event } = message;
  if (holds(host.tree, event.id)) return screenEventProblems(host.catalog, host.tree, event, drawn).length === 0;
  // The last words from a field that has gone count once, checked against the tree that held it. The numbered edit marks typing.
  const typed = event.event === "change" && event.value !== undefined && Object.hasOwn(event.value, "edit");
  if (!typed || host.lastWords.includes(event.id) || screenEventProblems(host.catalog, drawn, event, drawn).length > 0) return false;
  host.lastWords.push(event.id);
  return true;
};

/** The brain has stopped, so nobody will answer what the person did. */
const handBackEvents = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  if (host.active?.type === "event") effects.push(refusal(host.active));
  for (const item of host.queue) if (item.type === "queued-event") effects.push(refusal(item.message));
};

const pump = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  if (host.lock !== "held" || host.active !== null) return;
  if (host.phase !== "running" && host.phase !== "closing" && !(host.phase === "background" && (host.backgroundWork || host.inForeground))) return;

  if (host.phase !== "closing" && (host.phase !== "background" || host.backgroundWork) &&
      host.queue.length === 0 && host.inbox.length > 0 && host.deliveredErrand === null) {
    const entry = host.inbox[0]!;
    host.deliveredErrand = entry.id;
    host.errandCommitted = false;
    host.errandFailedPaths = [];
    host.queue.push({ v: REFERENCE_PROTOCOL_VERSION, now: host.lastNow, type: "errand", value: entry.value });
  }

  let next: Message | undefined;
  while (host.queue.length > 0) {
    const first = host.queue[0]!;
    if (host.phase === "background" && !host.inForeground && host.backgroundWork &&
        (first.type === "queued-event" || !canSendInBackground(host, first))) return;
    host.queue.shift();
    if (first.type !== "queued-event") { next = first; break; }
    // Its turn has come, and every reply before it has changed the screen by now.
    if (eventCounts(host, first)) { next = first.message; break; }
    effects.push(refusal(first.message));
  }
  if (!next) {
    finishLifecycle(host, effects);
    return;
  }
  if (next.type === "answer") {
    const item = findJob(host, next.id, host.generation);
    if (item?.state === "answer-waiting") item.state = "answer-delivered";
  }
  host.active = next;
  host.activeMilliseconds = 0;
  effects.push({ type: "send", message: next, generation: host.generation });
};

const cancelJob = (host: ReferenceHost, item: ReferenceOpenJob, now: Timestamp, effects: ReferenceEffect[], answerBrain: boolean): void => {
  if (item.state === "complete" || item.state === "discarded" || item.state === "answer-delivered") return;
  if (item.state === "running") effects.push({ type: "cancel-job", id: item.job.id, generation: item.generation });
  removeQueuedAnswer(host, item.job.id);
  if (answerBrain && host.phase !== "closing") {
    item.state = "answer-waiting";
    item.answer = { ok: false, error: "cancelled" };
    pushAnswer(host, item.job.id, item.answer, now);
  } else {
    item.state = "discarded";
  }
};

const lockReleaseEffect = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  if (host.lock === "held") effects.push({ type: "lock", action: "release" });
  host.lock = "released";
};

const failVersion = (host: ReferenceHost, effects: ReferenceEffect[]): ReferenceStep => {
  handBackEvents(host, effects);
  host.phase = "fallback";
  host.queue = [];
  host.active = null;
  host.jobs = host.jobs.map((item) => item.state === "running" || item.state === "answer-waiting"
    ? { ...item, state: "discarded" } : item);
  lockReleaseEffect(host, effects);
  effects.push({ type: "fallback", reason: "version" });
  effects.push({ type: "drop-brain", generation: host.generation });
  return { host, effects };
};

const fault = (
  host: ReferenceHost,
  now: Timestamp,
  start: Extract<Message, { type: "start" }> | undefined,
  effects: ReferenceEffect[],
): ReferenceStep => {
  const failedDuringStart = host.active?.type === "start";
  if (failedDuringStart) {
    const failures = host.failures.filter((at) => {
      const age = asBigInt(now) - asBigInt(at);
      return age >= 0n && age <= BigInt(REPEATED_FAILURE_WINDOW_MS);
    });
    failures.push(now);
    host.failures = failures;
    effects.push({ type: "persist-failures", failures: [...failures] });
  }
  for (const item of host.jobs) if (item.state === "running") effects.push({ type: "cancel-job", id: item.job.id, generation: item.generation });
  host.jobs = host.jobs.map((item) => item.state === "complete" ? item : { ...item, state: "discarded" });
  handBackEvents(host, effects);
  host.active = null;
  host.activeMilliseconds = 0;
  host.queue = [];
  host.deliveredErrand = null;
  host.errandWrites = [];
  host.errandCommitted = false;
  host.errandFailedPaths = [];
  host.closingJobs = [];
  host.backgroundJobs = [];
  if (host.failures.length >= 2) {
    host.phase = "fallback";
    lockReleaseEffect(host, effects);
    effects.push({ type: "fallback", reason: "repeated-failure" });
    effects.push({ type: "drop-brain", generation: host.generation });
    return { host, effects };
  }
  if (host.platform === "phone") {
    host.phase = "fallback";
    lockReleaseEffect(host, effects);
    effects.push({ type: "fallback", reason: "brain-stopped" });
    effects.push({ type: "drop-brain", generation: host.generation });
    return { host, effects };
  }
  if (!start) {
    host.phase = "fallback";
    lockReleaseEffect(host, effects);
    effects.push({ type: "fallback", reason: "brain-stopped" });
    effects.push({ type: "drop-brain", generation: host.generation });
    return { host, effects };
  }
  if (host.lock !== "held") {
    host.phase = "waiting";
    host.lock = "waiting";
    host.lockPurpose = "foreground";
    effects.push({ type: "lock", action: "acquire" });
    host.pendingStart = clone(start);
    host.pendingStart.now = now;
    return { host, effects };
  }
  host.generation++;
  host.phase = "running";
  host.lockPurpose = null;
  host.loadedRevision = host.revision;
  host.pendingStart = null;
  const nextStart = clone(start);
  nextStart.now = now;
  host.capabilities = nextStart.capabilities;
  host.queue = [nextStart];
  effects.push({ type: "restart", generation: host.generation });
  pump(host, effects);
  return { host, effects };
};

export function stepReferenceHost(previous: ReferenceHost, input: ReferenceInput): ReferenceStep {
  const host = clone(previous);
  const effects: ReferenceEffect[] = [];
  const now = nowOf(input);
  const elapsed = asBigInt(now) - asBigInt(host.lastNow);
  const delta = elapsed <= 0n ? 0 : Number(elapsed > BigInt(BRAIN_REPLY_TIMEOUT_MS) ? BigInt(BRAIN_REPLY_TIMEOUT_MS) : elapsed);
  if ((host.inForeground || host.backgroundWork) && host.active !== null) host.activeMilliseconds += delta;
  if (asBigInt(now) > asBigInt(host.lastNow)) host.lastNow = now;

  if (input.type === "reply" && (input.reply as { v?: unknown }).v !== REFERENCE_PROTOCOL_VERSION) {
    if (host.active?.type === "start") return failVersion(host, effects);
    effects.push({ type: "report", reason: "reply version differs outside start" });
    return { host, effects };
  }
  const problems = referenceInputProblems(input, host);
  if (problems.length) {
    effects.push({ type: "report", reason: problems.join("; ") });
    return { host, effects };
  }

  switch (input.type) {
    case "open": {
      host.platform = input.platform;
      host.revision = input.revision;
      host.lastNow = input.now;
      host.failures = (input.failureHistory ?? host.failures).filter((at) => {
        const age = asBigInt(input.now) - asBigInt(at);
        return age >= 0n && age <= BigInt(REPEATED_FAILURE_WINDOW_MS);
      });
      host.pendingStart = clone(input.start);
      if (input.lock === "busy") {
        host.phase = "waiting";
        host.lock = "waiting";
        host.lockPurpose = "initial";
        effects.push({ type: "lock", action: "wait" });
        effects.push({ type: "fallback", reason: "store-in-use" });
        effects.push({ type: "offer-takeover", errand: input.errand ? clone(input.errand) : null, action: "ask-current-host-to-release" });
        if (input.errand) {
          host.inbox.push(clone(input.errand));
          effects.push({ type: "inbox", action: "append", entry: clone(input.errand) });
        }
        return { host, effects };
      }
      host.phase = "running";
      host.lock = "held";
      host.lockPurpose = null;
      host.inForeground = true;
      host.loadedRevision = input.revision;
      host.capabilities = input.start.capabilities;
      host.generation++;
      host.queue.push(clone(input.start));
      effects.push({ type: "lock", action: "acquire" });
      pump(host, effects);
      return { host, effects };
    }
    case "lock-acquired": {
      if (host.phase !== "waiting" && host.phase !== "background") {
        effects.push({ type: "report", reason: "unexpected lock acquisition" });
        return { host, effects };
      }
      const purpose = host.lockPurpose ?? (host.phase === "background" ? "background" : "foreground");
      host.lock = "held";
      host.lockPurpose = null;
      host.revision = input.revision;
      effects.push({ type: "lock", action: "acquire" });
      if (host.loadedRevision === null || host.loadedRevision !== input.revision) {
        host.generation++;
        host.phase = purpose === "background" ? "background" : "running";
        host.backgroundWork = purpose === "background";
        host.loadedRevision = input.revision;
        host.capabilities = input.start.capabilities;
        host.active = null;
        host.jobs = [];
        host.deliveredErrand = null;
        host.errandWrites = [];
        host.errandCommitted = false;
        host.errandFailedPaths = [];
        host.queue.unshift(clone(input.start));
      } else if (purpose === "initial") {
        host.phase = "running";
        host.queue.unshift(clone(host.pendingStart ?? input.start));
        host.pendingStart = null;
      } else if (purpose === "background") {
        host.phase = "background";
        host.backgroundWork = true;
      } else {
        host.phase = "running";
        host.inForeground = true;
      }
      pump(host, effects);
      finishLifecycle(host, effects);
      return { host, effects };
    }
    case "message": {
      if (host.phase === "stopped" || host.phase === "fallback") {
        effects.push({ type: "report", reason: `message ${input.message.type} ignored while host is ${host.phase}` });
        return { host, effects };
      }
      if (input.message.type === "life" && input.message.state === "background") host.inForeground = false;
      if (input.message.type === "life" && input.message.state === "foreground") {
        host.inForeground = true;
        if (host.phase === "background" && host.lock === "released") {
          host.phase = "waiting";
          host.lock = "waiting";
          host.lockPurpose = "foreground";
          effects.push({ type: "lock", action: "acquire" });
        }
      }
      if (input.message.type === "life" && input.message.state === "closing" &&
          host.phase === "background" && host.lock === "released") {
        host.phase = "waiting";
        host.lock = "waiting";
        host.lockPurpose = "background";
        effects.push({ type: "lock", action: "acquire" });
      }
      if (input.message.type === "wake" && host.wakeAt !== null && asBigInt(input.message.now) >= asBigInt(host.wakeAt)) host.wakeAt = null;
      host.queue.push(clone(input.message));
      pump(host, effects);
      return { host, effects };
    }
    case "event": {
      if (host.phase === "stopped" || host.phase === "fallback") {
        effects.push(refusal(input.message));
        return { host, effects };
      }
      host.queue.push({ type: "queued-event", message: clone(input.message), drawn: clone(input.drawn) });
      pump(host, effects);
      return { host, effects };
    }
    case "reply": {
      if ("unsupportedVersion" in input.reply) {
        if (host.active?.type === "start") return failVersion(host, effects);
        effects.push({ type: "report", reason: "unsupported host version outside start" });
        return { host, effects };
      }
      if (host.active === null) {
        effects.push({ type: "report", reason: "reply with no message in flight" });
        return { host, effects };
      }
      const active = host.active;
      if (active.type === "start" && host.failures.length > 0) {
        host.failures = [];
        effects.push({ type: "persist-failures", failures: [] });
      }
      if (active.type === "answer") {
        const item = findJob(host, active.id, host.generation);
        if (item?.state === "answer-delivered") item.state = "complete";
      }
      host.active = null;
      host.activeMilliseconds = 0;
      if (active.type === "life" && active.state === "background") {
        host.phase = "background";
        host.backgroundWork = true;
      } else if (active.type === "life" && active.state === "closing") {
        host.phase = "closing";
        host.backgroundWork = false;
      } else if (active.type === "life" && active.state === "foreground") {
        host.phase = "running";
      }
      host.wakeAt = input.reply.wakeAt ?? null;

      const treeProblems = replyTreeProblems(host.catalog, input.reply as NormalReply);
      if (treeProblems.length) {
        // The last good screen stays, and so do its focus and its words: these were about a screen nobody sees.
        effects.push({ type: "report", reason: treeProblems.map((p) => `${p.path}: ${p.message}`).join("; ") });
      } else {
        if (input.reply.tree) {
          host.tree = clone(input.reply.tree);
          host.lastWords = host.lastWords.filter((id) => !holds(host.tree!, id));
          effects.push({ type: "draw", tree: clone(input.reply.tree) });
        }
        if (input.reply.focus !== undefined) {
          if (host.tree !== null && holds(host.tree, input.reply.focus)) effects.push({ type: "focus", id: input.reply.focus });
          else effects.push({ type: "report", reason: `focus ${input.reply.focus} is not on the screen` });
        }
        if (input.reply.say !== undefined) effects.push({ type: "say", words: input.reply.say });
      }

      const closing = host.phase === "closing";
      const previouslyOpen = new Set(host.jobs.filter((item) => item.state === "running" || item.state === "answer-waiting").map((item) => item.job.id));
      const errandId = host.deliveredErrand;
      const launched: ReferenceJob[] = [];
      const jobs = "jobs" in input.reply ? input.reply.jobs ?? [] : [];
      for (const job of jobs) {
        const prior = host.jobs.find((item) => item.job.id === job.id && item.generation === host.generation);
        if (prior) {
          effects.push({ type: "report", reason: `duplicate open job ${job.id}` });
          continue;
        }
        const allowedWhileClosing = job.finish === true || isFileWrite(job);
        if (closing && !allowedWhileClosing) {
          host.jobs.push({ job: clone(job), generation: host.generation, state: "discarded" });
          continue;
        }
        const item: ReferenceOpenJob = {
          job: clone(job), generation: host.generation, state: "running",
          ...(errandId ? { errandId } : {}),
        };
        host.jobs.push(item);
        if (!["request", "file-read", "file-write", "file-delete", "setting-read", "setting-write", "key-read", "key-write", "random", "action"].includes(job.kind) &&
            !(job.kind.startsWith("App.") && host.capabilities.includes(job.kind))) {
          item.state = "answer-waiting";
          item.answer = { ok: false, error: "unsupported" };
          if (!closing) pushAnswer(host, job.id, item.answer, input.now);
        } else {
          effects.push({ type: "start-job", job: clone(job), generation: host.generation });
          launched.push(job);
        }
      }

      for (const id of input.reply.cancel ?? []) {
        const item = findJob(host, id, host.generation);
        if (!item || (closing && (item.job.finish === true || (jobs.some((job) => job.id === id) && isFileWrite(item.job))))) continue;
        cancelJob(host, item, input.now, effects, !closing);
      }

      if (errandId !== null) {
        host.errandWrites = [...new Set([...host.errandWrites, ...launched.filter(isFileWrite).map((job) => job.id)])];
        if (jobs.length === 0 && host.errandWrites.length === 0) acknowledgeErrand(host, effects, true);
      }
      if (active.type === "life" && active.state === "background") {
        host.backgroundJobs = host.jobs
          .filter((item) => item.job.kind === "file-write" && item.state === "running")
          .map((item) => item.job.id);
      }
      if (closing) {
        for (const item of host.jobs) {
          if (!previouslyOpen.has(item.job.id) || item.state === "complete" || item.state === "discarded" || item.job.finish === true) continue;
          cancelJob(host, item, input.now, effects, false);
        }
        const closingIds = new Set<string>();
        for (const item of host.jobs) {
          const fromFinalReply = jobs.some((job) => job.id === item.job.id);
          if (item.state === "running" && (item.job.finish === true || (fromFinalReply && isFileWrite(item.job)))) closingIds.add(item.job.id);
        }
        host.closingJobs = [...closingIds];
      }
      pump(host, effects);
      finishLifecycle(host, effects);
      return { host, effects };
    }
    case "version-mismatch":
      return failVersion(host, effects);
    case "job-result":
    case "job-timeout": {
      const item = findJob(host, input.id, input.generation);
      if (!item || item.state !== "running") return { host, effects };
      const answer: ReferenceAnswer = input.type === "job-timeout"
        ? { ok: false, error: "timed-out" }
        : clone(input.answer);
      item.state = "answer-waiting";
      item.answer = answer;
      if (input.type === "job-result" && item.job.kind === "file-write" && answer.ok) {
        host.revision++;
        if (host.lock === "held") host.loadedRevision = host.revision;
      }
      if (item.job.kind === "file-write") {
        host.errandWrites = host.errandWrites.filter((id) => id !== item.job.id);
        if (item.errandId && item.errandId === host.deliveredErrand) {
          const path = typeof item.job.input === "object" && item.job.input !== null && !Array.isArray(item.job.input)
            ? item.job.input.path : undefined;
          if (answer.ok) {
            host.errandCommitted = true;
            if (typeof path === "string") host.errandFailedPaths = host.errandFailedPaths.filter((failed) => failed !== path);
          } else if (typeof path === "string" && !host.errandFailedPaths.includes(path)) {
            host.errandFailedPaths.push(path);
          }
          acknowledgeErrand(host, effects);
        }
      }
      if (host.phase === "closing") {
        item.state = "complete";
      } else {
        pushAnswer(host, item.job.id, answer, input.now);
      }
      if (host.phase === "background") {
        host.backgroundJobs = host.jobs.filter((entry) => entry.job.kind === "file-write" && entry.state === "running").map((entry) => entry.job.id);
      }
      pump(host, effects);
      finishLifecycle(host, effects);
      return { host, effects };
    }
    case "inbox-arrived": {
      if (host.inbox.some((entry) => entry.id === input.entry.id)) {
        effects.push({ type: "report", reason: `duplicate inbox entry ${input.entry.id}` });
        return { host, effects };
      }
      host.inbox.push(clone(input.entry));
      effects.push({ type: "inbox", action: "append", entry: clone(input.entry) });
      if (host.phase === "background" && host.lock === "released") {
        host.phase = "waiting";
        host.lock = "waiting";
        host.lockPurpose = "background";
        effects.push({ type: "lock", action: "acquire" });
        return { host, effects };
      }
      pump(host, effects);
      return { host, effects };
    }
    case "brain-fault":
      return fault(host, input.now, input.start, effects);
    case "clock": {
      if (host.active !== null && host.activeMilliseconds >= BRAIN_REPLY_TIMEOUT_MS) {
        return fault(host, input.now, input.start, effects);
      }
      if (host.wakeAt !== null && asBigInt(input.now) >= asBigInt(host.wakeAt)) {
        host.wakeAt = null;
        host.queue.push({ v: REFERENCE_PROTOCOL_VERSION, now: input.now, type: "wake" });
        if (host.phase === "background" && host.lock === "released") {
          host.backgroundWork = true;
          host.phase = "waiting";
          host.lock = "waiting";
          host.lockPurpose = "background";
          effects.push({ type: "lock", action: "acquire" });
        }
        pump(host, effects);
        finishLifecycle(host, effects);
      }
      return { host, effects };
    }
  }
}

export function replayReferenceCases(cases: ReferenceCases): ReferenceReplayStep[] {
  const catalog = screenCatalog(cases.parts);
  const replayed: ReferenceReplayStep[] = [];
  for (const c of cases.cases) {
    let host = createReferenceHost(c.initial.platform, c.initial.failureHistory, catalog);
    c.steps.forEach(({ input }, index) => {
      const actual = stepReferenceHost(host, input);
      replayed.push({ caseId: c.id, index, actual });
      host = actual.host;
    });
  }
  return replayed;
}

/** Mismatches are returned rather than thrown, so build can stop before copying a drifted vector to dist. */
export function checkReferenceCases(cases: ReferenceCases, transition: ReferenceTransition = stepReferenceHost): string[] {
  const problems: string[] = [];
  if (cases.version !== APP_HOST_REFERENCE_VERSION) problems.push(`cases.version: expected ${APP_HOST_REFERENCE_VERSION}, got ${cases.version}`);
  const ids = new Set<string>();
  const covered = new Set<ReferenceRule>();
  const catalog = screenCatalog(cases.parts);
  for (const c of cases.cases) {
    if (!c.id || ids.has(c.id)) problems.push(`${c.id || "(unnamed)"}: case id is empty or repeated`);
    ids.add(c.id);
    for (const rule of c.covers) {
      if (!REFERENCE_RULES.includes(rule)) problems.push(`${c.id}: unknown covered rule ${rule}`);
      covered.add(rule);
    }
    if (c.steps.length === 0) problems.push(`${c.id}: case has no steps`);
    let host = createReferenceHost(c.initial.platform, c.initial.failureHistory, catalog);
    c.steps.forEach(({ input, expect }, index) => {
      const at = `${c.id}[${index}]`;
      const malformed = referenceInputProblems(input, host);
      if (malformed.length) problems.push(`${at}.input: ${malformed.join("; ")}`);
      const actual = transition(host, input);
      const visible = referenceVisibleEffects(actual.effects);
      if (!same(visible, expect.effects)) {
        problems.push(`${at}.effects: got ${stringifyAppHostJson(visible as unknown as Json)}, expected ${stringifyAppHostJson(expect.effects as unknown as Json)}`);
      }
      for (const [key, value] of Object.entries(expect.state ?? {})) {
        if (!same((actual.host as unknown as Record<string, unknown>)[key], value)) {
          problems.push(`${at}.state.${key}: got ${stringifyAppHostJson((actual.host as unknown as Record<string, unknown>)[key] as Json)}, expected ${stringifyAppHostJson(value as Json)}`);
        }
      }
      host = actual.host;
    });
  }
  for (const rule of REFERENCE_RULES) if (!covered.has(rule)) problems.push(`coverage: no case covers ${rule}`);
  return problems;
}
