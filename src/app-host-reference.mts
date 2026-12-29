import {
  APP_HOST_VERSION,
  messageProblems,
  replyProblems,
  replyTreeProblems,
  stringifyAppHostJson,
  STORE_JOBS,
  type Job,
  type JobError,
  type Json,
  type Message,
  type NormalReply,
  type Timestamp,
  type UnknownJob,
  type UnsupportedVersionReply,
} from "./app-host.mts";
import { type ComposedNode } from "./composed.mts";
import { screenCatalog, screenEventProblems, type ScreenCatalog, type ScreenPart } from "./screen.mts";

// The executable, deliberately small account of the app-host decision. This is a test oracle, not a kit runtime:
// it owns no clock, storage, lock, process or screen and performs none of the work it describes.
//
// Every input changes the state, and then `settle` alone decides what is sent next, when a new brain starts, and when
// the lock goes. standard/hx/app-host/README.md has the rules in words.

export const APP_HOST_REFERENCE_VERSION = "1.0.0";
export const BRAIN_REPLY_TIMEOUT_MS = 10_000;
/** A brain that lasts this long after its start, or goes to the back or closes in good order, has started well. */
export const GOOD_START_MS = 60_000;
/** After this many bad starts in a row the host shows the app's own fallback. */
export const BAD_STARTS = 2;
export const REFERENCE_RULES = [
  "serialized-messages",
  "queued-message-order",
  "store-lock-conflict",
  "opening-link-once",
  "wait-and-resume-unchanged",
  "restart-after-store-change",
  "old-work-never-reaches-a-new-brain",
  "back-lets-go-after-its-saves",
  "back-work-holds-the-lock",
  "time-up-lets-go",
  "errand-goes-after-its-saves",
  "errand-given-again-to-a-new-brain",
  "job-answer-once",
  "cancel-waiting-answer",
  "timeout-drops-late-result",
  "unknown-job-unsupported",
  "job-ids-are-never-reused",
  "wake-replaced",
  "wake-cleared",
  "wake-after-sleep",
  "closing-lets-saves-and-finish-run",
  "closing-cancels-the-rest",
  "closing-sends-nothing-more",
  "version-update-required",
  "web-brain-restarts",
  "saves-outlive-a-stopped-brain",
  "links-outlive-a-stopped-brain",
  "phone-fault-fallback",
  "bad-starts-in-a-row",
  "silent-brain-stops-at-ten-seconds",
  "only-running-time-counts",
  "push-in-the-back-takes-the-lock",
  "opened-in-the-back",
  "lossless-timestamps",
  "event-checked-in-turn",
  "event-checked-against-what-was-drawn",
  "event-held-while-waiting",
  "event-handed-back-when-brain-stops",
  "last-words-of-a-gone-field",
  "bad-tree-not-drawn-rest-counts",
  "bad-part-of-a-reply-left-out",
  "focus-and-say-need-their-screen",
] as const;
export type ReferenceRule = (typeof REFERENCE_RULES)[number];
export type ReferencePlatform = "web" | "phone";
export type ReferenceError = JobError;
export type ReferenceJob = Job | UnknownJob;
export type ReferenceAnswer = Extract<Message, { type: "answer" }>["result"];
export type ReferenceReply = (Omit<NormalReply, "jobs"> & { jobs?: ReferenceJob[] }) | UnsupportedVersionReply;
type Start = Extract<Message, { type: "start" }>;
export type ReferenceEventMessage = Extract<Message, { type: "event" }>;
export interface ReferenceInboxEntry {
  id: string;
  value: Json;
}
/** An event waiting its turn, with the tree that was on the screen when the person acted, just as the app sent it. */
export interface ReferenceQueuedEvent {
  type: "queued-event";
  message: ReferenceEventMessage;
  drawn: ComposedNode;
}
export interface ReferenceOpenJob {
  job: ReferenceJob;
  generation: number;
  /** `finishing` is a save whose brain has gone: it runs to its end and nobody is told. */
  state: "running" | "finishing" | "answer-waiting" | "answer-delivered" | "ended";
  /** While it runs in the back, the host keeps the lock. */
  holdsLock: boolean;
}

export interface ReferenceHost {
  platform: ReferencePlatform;
  catalog: ScreenCatalog;
  phase: "new" | "running" | "background" | "waiting" | "closing" | "stopped" | "fallback";
  inForeground: boolean;
  lock: "held" | "released" | "waiting";
  /** There is work to do in the back, so its jobs keep the lock. */
  backWork: boolean;
  /** The store's revision, and the one the brain knows. Null: there is no brain, and the next thing it gets is a start. */
  revision: number;
  loadedRevision: number | null;
  generation: number;
  nextStart: Start | null;
  /** The link that opened the app, until a brain has answered a start that held it. */
  openedWith: string | null;
  capabilities: string[];
  /** Starts in a row that haven't proved good, this one included. The host keeps it on disk, because a crash takes the app with it. */
  unprovedStarts: number;
  startedAt: Timestamp | null;
  queue: (Message | ReferenceQueuedEvent)[];
  active: Message | null;
  activeMilliseconds: number;
  jobs: ReferenceOpenJob[];
  wakeAt: Timestamp | null;
  inbox: ReferenceInboxEntry[];
  /** Entries this brain has been given. */
  given: string[];
  /** Entries the brain is done with, and the saves each waits for. */
  leaving: { entry: string; saves: string[]; generation: number }[];
  /** The newest tree that passed its check: what is on the screen, and what events are checked against. */
  tree: ComposedNode | null;
  /** The newest edit sent for each field that has gone from the screen. */
  lastWords: Record<string, number>;
}

/** What a host reads beside the brain's files, each time it gets the lock: another process may have changed all of it. */
export interface ReferenceStore {
  revision: number;
  unprovedStarts: number;
  inbox: ReferenceInboxEntry[];
}

export type ReferenceInput =
  | { type: "open"; platform: ReferencePlatform; now: Timestamp; lock: "acquired"; store: ReferenceStore; start: Start; inBack?: boolean }
  // Without the lock it reads nothing, and leaves what it was opened for in the inbox.
  | { type: "open"; platform: ReferencePlatform; now: Timestamp; lock: "busy"; start: Start; errand?: ReferenceInboxEntry }
  | { type: "lock-acquired"; now: Timestamp; store: ReferenceStore; start: Start }
  | { type: "message"; message: Extract<Message, { type: "life" | "device" }> }
  | { type: "event"; message: ReferenceEventMessage; drawn: ComposedNode }
  | { type: "reply"; reply: unknown; now: Timestamp }
  | { type: "job-result"; id: string; generation: number; answer: ReferenceAnswer; now: Timestamp }
  | { type: "job-timeout"; id: string; generation: number; now: Timestamp }
  // Another process has put an entry in the inbox.
  | { type: "inbox-arrived"; entry: ReferenceInboxEntry; now: Timestamp }
  | { type: "brain-fault"; now: Timestamp; start: Start }
  // The platform is about to put the app to sleep.
  | { type: "time-up"; now: Timestamp }
  // `ran` is how many milliseconds the app has been running since the last clock input, or since the message in flight
  // was sent if that's later. Time asleep isn't in it. `start` is for the brain that replaces one that never replied.
  | { type: "clock"; now: Timestamp; ran: number; start?: Start };

export type ReferenceEffect =
  | { type: "lock"; action: "acquire" | "release" | "wait" }
  | { type: "inbox"; action: "append" | "delete"; entry: ReferenceInboxEntry }
  | { type: "send"; message: Message; generation: number }
  | { type: "draw"; tree: ComposedNode }
  | { type: "focus"; id: string }
  | { type: "say"; words: string }
  // The event won't be answered, so its part stops waiting: a switch follows the tree, and sent words go back in their box.
  | { type: "refuse-event"; id: string; event: string }
  | { type: "start-job"; job: ReferenceJob; generation: number }
  | { type: "cancel-job"; id: string; generation: number }
  | { type: "fallback"; reason: "store-in-use" | "version" | "brain-stopped" | "bad-starts" }
  | { type: "offer-takeover" }
  | { type: "drop-brain"; generation: number }
  | { type: "persist-starts"; count: number }
  | { type: "report"; reason: string };
/** What the cases hold: no generation, which each host counts its own way, and no reason, which is for people to read. */
export type ReferenceVisibleEffect = Record<string, unknown> & { type: ReferenceEffect["type"] };
export interface ReferenceStep {
  host: ReferenceHost;
  effects: ReferenceEffect[];
}
export interface ReferenceExpected {
  effects: ReferenceVisibleEffect[];
  state?: Partial<Pick<ReferenceHost,
    "phase" | "lock" | "inForeground" | "revision" | "loadedRevision" | "wakeAt" | "inbox" | "generation" | "unprovedStarts" | "tree">>;
}
export interface ReferenceCaseStep {
  input: ReferenceInput;
  expect: ReferenceExpected;
}
export interface ReferenceCase {
  id: string;
  description: string;
  covers: ReferenceRule[];
  steps: ReferenceCaseStep[];
}
export interface ReferenceCases {
  version: string;
  /** The app's own screen parts, for `screenCatalog`, that the cases' trees use beside Ouro's. */
  parts?: Record<string, ScreenPart>;
  cases: ReferenceCase[];
}
export type ReferenceTransition = (host: ReferenceHost, input: ReferenceInput) => ReferenceStep;

/** What a person or a server sent the app for, which is worth waking for. A changed text size isn't. */
const isCall = (message: Message | ReferenceQueuedEvent): boolean => message.type === "device" && (message.change === "link" || message.change === "push");
const JOB_KINDS = ["request", "file-read", "file-write", "file-delete", "setting-read", "setting-write", "key-read", "key-write", "random", "action"];
const clone = <T,>(value: T): T => structuredClone(value);
const since = (now: Timestamp, then: Timestamp): bigint => BigInt(now) - BigInt(then);
const same = (left: unknown, right: unknown): boolean => left !== undefined && right !== undefined && stringifyAppHostJson(left as Json) === stringifyAppHostJson(right as Json);
const isSave = (job: ReferenceJob): boolean => (STORE_JOBS as readonly string[]).includes(job.kind);
const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const holds = (node: ComposedNode, id: string): boolean => node.id === id || node.children.some((child) => holds(child, id));

export function referenceVisibleEffects(effects: ReferenceEffect[]): ReferenceVisibleEffect[] {
  return effects.map((effect) => {
    const { generation: _generation, ...visible } = effect as ReferenceEffect & { generation?: number };
    return visible.type === "report" ? { type: "report" } : visible;
  });
}

export function createReferenceHost(catalog: ScreenCatalog = screenCatalog()): ReferenceHost {
  return {
    platform: "web", catalog, phase: "new", inForeground: true, lock: "released", backWork: false,
    revision: 0, loadedRevision: null, generation: 0, nextStart: null, openedWith: null, capabilities: [],
    unprovedStarts: 0, startedAt: null, queue: [], active: null, activeMilliseconds: 0, jobs: [], wakeAt: null,
    inbox: [], given: [], leaving: [], tree: null, lastWords: {},
  };
}

export function createStart(now: Timestamp, seed: string, link: string | null = null): Start {
  return {
    v: APP_HOST_VERSION, now, type: "start", capabilities: [], link, seed,
    device: { timeZone: "UTC", language: "en", network: "online", textSize: 1, reducedMotion: false },
  };
}

const findJob = (host: ReferenceHost, id: string, generation: number) =>
  host.jobs.find((item) => item.job.id === id && item.generation === generation);

/** Problems in what the kit itself hands the host. A reply is the brain's, and `takeReply` checks it part by part. */
export function referenceInputProblems(input: ReferenceInput, host: ReferenceHost = createReferenceHost()): string[] {
  switch (input.type) {
    case "open":
    case "lock-acquired":
      return messageProblems(input.start);
    case "brain-fault":
    case "clock":
      return input.start ? messageProblems(input.start) : [];
    case "message":
    case "event":
      return messageProblems(input.message);
    case "job-result":
      return messageProblems(
        { v: APP_HOST_VERSION, now: input.now, type: "answer", id: input.id, result: input.answer },
        findJob(host, input.id, input.generation)?.job,
      );
    default:
      return [];
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Small steps
// ---------------------------------------------------------------------------------------------------------------

const answer = (host: ReferenceHost, item: ReferenceOpenJob, result: ReferenceAnswer, now: Timestamp): void => {
  item.state = "answer-waiting";
  host.queue.push({ v: APP_HOST_VERSION, now, type: "answer", id: item.job.id, result });
};

/** Stop a job, and take its answer back out of the queue if it's waiting there. */
const cancel = (host: ReferenceHost, item: ReferenceOpenJob, effects: ReferenceEffect[], answerAt: Timestamp | null): void => {
  if (item.state === "ended" || item.state === "answer-delivered") return;
  if (item.state === "running" || item.state === "finishing") effects.push({ type: "cancel-job", id: item.job.id, generation: item.generation });
  if (item.generation === host.generation) host.queue = host.queue.filter((m) => m.type !== "answer" || m.id !== item.job.id);
  const told = answerAt !== null && item.state !== "finishing";
  item.state = "ended";
  saveEnded(host, item, false, effects);
  if (told) answer(host, item, { ok: false, error: "cancelled" }, answerAt);
};

/** An errand goes once the saves in the reply that finished it have landed. When one didn't, the entry stays. */
const saveEnded = (host: ReferenceHost, item: ReferenceOpenJob, landed: boolean, effects: ReferenceEffect[]): void => {
  const waits = (l: ReferenceHost["leaving"][number]): boolean => l.generation === item.generation && l.saves.includes(item.job.id);
  if (!landed) {
    host.leaving = host.leaving.filter((l) => !waits(l));
    return;
  }
  for (const l of host.leaving) if (waits(l)) l.saves = l.saves.filter((id) => id !== item.job.id);
  clearInbox(host, effects);
};

const clearInbox = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  for (const { entry: id } of host.leaving.filter((l) => l.saves.length === 0)) {
    const entry = host.inbox.find((e) => e.id === id);
    if (entry) effects.push({ type: "inbox", action: "delete", entry });
    host.inbox = host.inbox.filter((e) => e.id !== id);
  }
  host.leaving = host.leaving.filter((l) => l.saves.length > 0);
};

const startedWell = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  host.startedAt = null;
  if (host.unprovedStarts === 0) return;
  host.unprovedStarts = 0;
  effects.push({ type: "persist-starts", count: 0 });
};

const askForLock = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  if (host.lock !== "released") return;
  host.lock = "waiting";
  effects.push({ type: "lock", action: "acquire" });
};

/** An app that has let go in the back takes the lock again for this. */
const wakeForWork = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  if (host.lock !== "released") return;
  host.backWork = true;
  askForLock(host, effects);
};

const letGo = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  host.backWork = false;
  if (host.lock === "held") effects.push({ type: "lock", action: "release" });
  host.lock = "released";
};

const gotLock = (host: ReferenceHost, store: ReferenceStore, effects: ReferenceEffect[]): void => {
  host.lock = "held";
  host.revision = store.revision;
  host.inbox = clone(store.inbox);
  host.unprovedStarts = store.unprovedStarts;
  // Another process has changed what this brain read, so it's out of date.
  if (host.loadedRevision !== null && host.loadedRevision !== store.revision) forgetBrain(host, effects);
  if (host.loadedRevision === null && host.unprovedStarts >= BAD_STARTS) showFallback(host, "bad-starts", effects);
};

const refuse = (message: ReferenceEventMessage): ReferenceEffect => ({ type: "refuse-event", id: message.id, event: message.event });
const refuseWaitingEvents = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  for (const item of host.queue) if (item.type === "queued-event") effects.push(refuse(item.message));
  host.queue = host.queue.filter((item) => item.type !== "queued-event");
};

const eventCounts = (host: ReferenceHost, { message, drawn }: ReferenceQueuedEvent): boolean => {
  if (host.tree === null) return false;
  const { v: _v, now: _now, type: _type, ...event } = message;
  if (holds(host.tree, event.id)) return screenEventProblems(host.catalog, host.tree, event, drawn).length === 0;
  // What a person typed in a field that has gone still counts, each numbered edit once, checked against the tree that held it.
  const edit = event.event === "change" ? event.value?.edit : undefined;
  if (typeof edit !== "number" || edit <= (host.lastWords[event.id] ?? -Infinity)) return false;
  if (screenEventProblems(host.catalog, drawn, event, drawn).length > 0) return false;
  host.lastWords[event.id] = edit;
  return true;
};

/** Forget everything that belonged to the old brain. Its saves run on; what a person or the system did waits for the new one. */
const forgetBrain = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  if (host.loadedRevision === null) return;
  effects.push({ type: "drop-brain", generation: host.generation });
  if (host.active?.type === "event") effects.push(refuse(host.active));
  for (const item of host.jobs) {
    if (item.state === "running" && isSave(item.job)) item.state = "finishing";
    else if (item.state === "running") cancel(host, item, effects, null);
    else if (item.state !== "finishing") item.state = "ended";
  }
  host.queue = host.queue.filter((item) => item.type === "queued-event" || item.type === "device" || item.type === "life");
  host.active = null;
  host.loadedRevision = null;
  host.wakeAt = null;
  host.given = [];
};

const showFallback = (host: ReferenceHost, reason: "version" | "brain-stopped" | "bad-starts", effects: ReferenceEffect[]): void => {
  forgetBrain(host, effects);
  refuseWaitingEvents(host, effects);
  host.queue = [];
  host.phase = "fallback";
  effects.push({ type: "fallback", reason });
  // The next launch tries again: an app that never got past its fallback could never be mended by an update to its data.
  if (reason !== "brain-stopped") startedWell(host, effects);
};

/** Nothing starts or is sent again: the app is on its way out, or its fallback is showing. */
const ended = (host: ReferenceHost): boolean => host.phase === "closing" || host.phase === "stopped" || host.phase === "fallback";

const brainStopped = (host: ReferenceHost, now: Timestamp, effects: ReferenceEffect[]): void => {
  // Its last reply has come, or it never had one: either way it's no longer needed.
  if (ended(host) || host.loadedRevision === null) return;
  if (host.startedAt !== null && since(now, host.startedAt) >= BigInt(GOOD_START_MS)) startedWell(host, effects);
  const closing = [host.active, ...host.queue].some((m) => m?.type === "life" && m.state === "closing");
  if (closing) {
    forgetBrain(host, effects);
    refuseWaitingEvents(host, effects);
    host.queue = [];
    host.phase = "closing";
  } else if (host.unprovedStarts >= BAD_STARTS) showFallback(host, "bad-starts", effects);
  else if (host.platform === "phone") showFallback(host, "brain-stopped", effects);
  else {
    forgetBrain(host, effects);
    refuseWaitingEvents(host, effects);
  }
};

// ---------------------------------------------------------------------------------------------------------------
// What happens next
// ---------------------------------------------------------------------------------------------------------------

/** Send the next message, start a new brain, let the lock go or stop, whichever is due. Nothing else decides those. */
const settle = (host: ReferenceHost, now: Timestamp, effects: ReferenceEffect[]): void => {
  if (!ended(host)) host.phase = host.lock === "held" ? "running" : host.lock === "waiting" ? "waiting" : "background";
  if (host.lock !== "held") return;
  const running = host.jobs.filter((item) => item.state === "running" || item.state === "finishing");
  if (host.phase === "fallback") {
    if (!running.length) letGo(host, effects);
    return;
  }
  if (host.phase === "closing") {
    if (running.length) return;
    if (host.loadedRevision !== null) effects.push({ type: "drop-brain", generation: host.generation });
    host.loadedRevision = null;
    host.phase = "stopped";
    startedWell(host, effects);
    letGo(host, effects);
    return;
  }
  if (host.active !== null) return;

  const errand = host.inbox.find((entry) => !host.given.includes(entry.id));
  if (host.loadedRevision === null && (host.inForeground || host.backWork || errand || host.queue.length > 0)) {
    // A new brain reads what was saved, so the old one's saves end first.
    if (host.nextStart === null || running.some((item) => item.state === "finishing")) return;
    const start: Start = { ...clone(host.nextStart), now, link: host.openedWith };
    host.generation++;
    host.loadedRevision = host.revision;
    host.capabilities = start.capabilities;
    host.nextStart = null;
    host.startedAt = now;
    host.unprovedStarts++;
    effects.push({ type: "persist-starts", count: host.unprovedStarts });
    // A start doesn't say where the app is, so a brain born in the back hears it next.
    if (!host.inForeground && !host.queue.some((item) => item.type === "life")) {
      host.queue.unshift({ v: APP_HOST_VERSION, now, type: "life", state: "background" });
    }
    host.queue.unshift(start);
  }

  if (host.queue.length === 0 && errand) {
    host.given.push(errand.id);
    host.queue.push({ v: APP_HOST_VERSION, now, type: "errand", id: errand.id, value: errand.value });
  }
  while (host.queue.length > 0) {
    const next = host.queue.shift()!;
    if (next.type === "queued-event") {
      // Its turn has come, and every reply before it has changed the screen by now.
      if (!eventCounts(host, next)) {
        effects.push(refuse(next.message));
        continue;
      }
      host.active = next.message;
    } else host.active = next;
    if (next.type === "answer") findJob(host, next.id, host.generation)!.state = "answer-delivered";
    if (!host.inForeground && (next.type === "wake" || next.type === "errand" || isCall(next))) host.backWork = true;
    host.activeMilliseconds = 0;
    effects.push({ type: "send", message: host.active, generation: host.generation });
    return;
  }
  // Nothing to say and nothing to wait for: an app in the back lets go.
  if (!host.inForeground && !running.some((item) => item.holdsLock || item.state === "finishing")) {
    host.phase = "background";
    startedWell(host, effects);
    letGo(host, effects);
  }
};

// ---------------------------------------------------------------------------------------------------------------
// A reply
// ---------------------------------------------------------------------------------------------------------------

/** Each part stands on its own: one that fails its check is reported and left out, and the rest counts. */
const soundParts = (host: ReferenceHost, reply: Record<string, unknown>, now: Timestamp, effects: ReferenceEffect[]): Omit<NormalReply, "jobs"> & { jobs: ReferenceJob[] } => {
  const sound: Record<string, unknown> = { v: APP_HOST_VERSION };
  const jobs: ReferenceJob[] = [];
  const check = (part: Record<string, unknown>): boolean => {
    const problems = replyProblems({ v: APP_HOST_VERSION, ...part });
    if (problems.length) effects.push({ type: "report", reason: problems.join("; ") });
    return problems.length === 0;
  };
  for (const [key, value] of Object.entries(reply)) {
    if (key === "v") continue;
    if (key !== "jobs" || !Array.isArray(value)) {
      if (check({ [key]: value })) sound[key] = value;
      continue;
    }
    for (const job of value) {
      const id = isObject(job) && typeof job.id === "string" && job.id.trim() ? job.id : null;
      if (id !== null && (findJob(host, id, host.generation) || jobs.some((j) => j.id === id))) {
        effects.push({ type: "report", reason: `job ${id} has had its answer promised already` });
      } else if (check({ jobs: [job] })) jobs.push(job as ReferenceJob);
      else if (id !== null) {
        // The brain may be waiting for it, so it hears that it won't happen.
        const item: ReferenceOpenJob = { job: { id, kind: "", input: null }, generation: host.generation, state: "ended", holdsLock: false };
        host.jobs.push(item);
        answer(host, item, { ok: false, error: "refused" }, now);
      }
    }
  }
  return { ...(sound as Omit<NormalReply, "jobs">), jobs };
};

const takeReply = (host: ReferenceHost, raw: unknown, now: Timestamp, effects: ReferenceEffect[]): void => {
  const active = host.active;
  if (active === null) {
    effects.push({ type: "report", reason: "a reply with no message in flight" });
    return;
  }
  if (!isObject(raw) || raw.v !== APP_HOST_VERSION || Object.hasOwn(raw, "unsupportedVersion")) {
    if (active.type === "start" && isObject(raw) && Object.hasOwn(raw, "v")) showFallback(host, "version", effects);
    // Otherwise it isn't a reply, and a brain that sends none is stopped after ten seconds.
    else effects.push({ type: "report", reason: "not a reply" });
    return;
  }
  host.active = null;
  if (active.type === "start") host.openedWith = null;
  if (active.type === "answer") findJob(host, active.id, host.generation)!.state = "ended";
  const closing = active.type === "life" && active.state === "closing";
  if (closing) host.phase = "closing";
  const reply = soundParts(host, raw, now, effects);

  // It answers with the newest state, so a wake still waiting from before is out of date.
  host.wakeAt = closing ? null : reply.wakeAt ?? null;
  host.queue = host.queue.filter((item) => item.type !== "wake");

  const treeProblems = replyTreeProblems(host.catalog, reply as NormalReply);
  if (treeProblems.length) {
    // The last good screen stays, and so do its focus and its words: these were about a screen nobody sees.
    effects.push({ type: "report", reason: treeProblems.map((p) => `${p.path}: ${p.message}`).join("; ") });
  } else {
    if (reply.tree) {
      host.tree = clone(reply.tree);
      host.lastWords = Object.fromEntries(Object.entries(host.lastWords).filter(([id]) => !holds(host.tree!, id)));
      effects.push({ type: "draw", tree: clone(reply.tree) });
    }
    if (reply.focus !== undefined) {
      if (host.tree !== null && holds(host.tree, reply.focus)) effects.push({ type: "focus", id: reply.focus });
      else effects.push({ type: "report", reason: `focus ${reply.focus} is not on the screen` });
    }
    if (reply.say !== undefined) effects.push({ type: "say", words: reply.say });
  }

  const saves: string[] = [];
  let everySaveStarted = true;
  for (const job of reply.jobs) {
    const item: ReferenceOpenJob = {
      job: clone(job), generation: host.generation, state: "ended",
      holdsLock: isSave(job) || host.backWork,
    };
    host.jobs.push(item);
    const refusal: JobError | null =
      !JOB_KINDS.includes(job.kind) && !(job.kind.startsWith("App.") && host.capabilities.includes(job.kind)) ? "unsupported"
      : isSave(job) && host.lock !== "held" ? "locked"
      : closing && job.finish !== true && !isSave(job) ? "cancelled"
      : null;
    if (refusal !== null) {
      if (isSave(job)) everySaveStarted = false;
      answer(host, item, { ok: false, error: refusal }, now);
      continue;
    }
    item.state = "running";
    if (isSave(job)) saves.push(job.id);
    effects.push({ type: "start-job", job: clone(job), generation: host.generation });
  }
  for (const id of reply.cancel ?? []) {
    const item = findJob(host, id, host.generation);
    if (item) cancel(host, item, effects, now);
  }
  for (const id of reply.errandsDone ?? []) {
    if (!host.inbox.some((e) => e.id === id) || !host.given.includes(id)) effects.push({ type: "report", reason: `no errand ${id} was given` });
    // A save cancelled in the same reply never lands, so it can't finish an errand.
    else if (everySaveStarted && saves.every((save) => findJob(host, save, host.generation)!.state === "running")) {
      host.leaving.push({ entry: id, saves: [...saves], generation: host.generation });
    }
  }
  clearInbox(host, effects);

  if (closing) {
    // Nobody is left to hear an answer.
    for (const item of host.jobs) {
      if (item.state === "running" && item.job.finish !== true && !isSave(item.job)) cancel(host, item, effects, null);
    }
    refuseWaitingEvents(host, effects);
    host.queue = [];
  }
};

// ---------------------------------------------------------------------------------------------------------------
// One step
// ---------------------------------------------------------------------------------------------------------------

export function stepReferenceHost(previous: ReferenceHost, input: ReferenceInput): ReferenceStep {
  const host = clone(previous);
  const effects: ReferenceEffect[] = [];
  const now = input.type === "message" || input.type === "event" ? input.message.now : input.now;
  const problems = referenceInputProblems(input, host);
  if (problems.length) {
    effects.push({ type: "report", reason: problems.join("; ") });
    return { host, effects };
  }
  if ("start" in input && input.start !== undefined) host.nextStart = clone(input.start);

  switch (input.type) {
    case "open": {
      host.platform = input.platform;
      host.openedWith = input.start.link;
      if (input.lock === "busy") {
        host.lock = "waiting";
        effects.push({ type: "lock", action: "wait" });
        if (input.errand) {
          // What it was opened for is in the inbox now, so it reaches the brain from there and only from there.
          host.openedWith = null;
          effects.push({ type: "inbox", action: "append", entry: clone(input.errand) });
        }
        effects.push({ type: "fallback", reason: "store-in-use" }, { type: "offer-takeover" });
        break;
      }
      effects.push({ type: "lock", action: "acquire" });
      host.inForeground = !input.inBack;
      host.backWork = !host.inForeground;
      gotLock(host, input.store, effects);
      break;
    }
    case "lock-acquired":
      if (host.lock !== "waiting") {
        effects.push({ type: "report", reason: "a lock nobody asked for" });
        break;
      }
      gotLock(host, input.store, effects);
      break;
    case "message": {
      if (ended(host)) break;
      const { message } = input;
      host.queue.push(clone(message));
      if (message.type === "life") {
        host.inForeground = message.state === "foreground";
        if (host.inForeground) host.backWork = false;
        if (message.state !== "background") askForLock(host, effects);
      } else if (isCall(message)) wakeForWork(host, effects);
      break;
    }
    case "event":
      if (ended(host)) effects.push(refuse(input.message));
      else host.queue.push({ type: "queued-event", message: clone(input.message), drawn: clone(input.drawn) });
      break;
    case "reply":
      takeReply(host, input.reply, now, effects);
      break;
    case "job-result":
    case "job-timeout": {
      const item = findJob(host, input.id, input.generation);
      if (!item || (item.state !== "running" && item.state !== "finishing")) break;
      const result: ReferenceAnswer = input.type === "job-timeout" ? { ok: false, error: "timed-out" } : clone(input.answer);
      const told = item.state !== "finishing";
      item.state = "ended";
      if (isSave(item.job)) {
        if (result.ok) {
          host.revision++;
          if (host.loadedRevision !== null) host.loadedRevision = host.revision;
        }
        saveEnded(host, item, result.ok, effects);
      }
      if (told) answer(host, item, result, now);
      break;
    }
    case "inbox-arrived":
      if (ended(host)) break;
      if (!host.inbox.some((entry) => entry.id === input.entry.id)) host.inbox.push(clone(input.entry));
      wakeForWork(host, effects);
      break;
    case "brain-fault":
      brainStopped(host, now, effects);
      break;
    case "time-up":
      // iOS ends an app that sleeps with a lock.
      if (host.inForeground || host.lock !== "held") break;
      for (const item of host.jobs) {
        if ((item.state === "running" && (item.holdsLock || ended(host))) || item.state === "finishing") cancel(host, item, effects, now);
      }
      if (ended(host)) break;
      startedWell(host, effects);
      letGo(host, effects);
      break;
    case "clock":
      if (host.active !== null) {
        host.activeMilliseconds += input.ran;
        if (host.activeMilliseconds >= BRAIN_REPLY_TIMEOUT_MS) {
          brainStopped(host, now, effects);
          break;
        }
      }
      if (host.startedAt !== null && host.active?.type !== "start" && since(now, host.startedAt) >= BigInt(GOOD_START_MS)) startedWell(host, effects);
      if (host.wakeAt === null || since(now, host.wakeAt) < 0n) break;
      host.wakeAt = null;
      host.queue.push({ v: APP_HOST_VERSION, now, type: "wake" });
      wakeForWork(host, effects);
      break;
  }
  settle(host, now, effects);
  return { host, effects };
}

// ---------------------------------------------------------------------------------------------------------------
// The cases
// ---------------------------------------------------------------------------------------------------------------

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
    let host = createReferenceHost(catalog);
    for (const [index, { input, expect }] of c.steps.entries()) {
      const at = `${c.id}[${index}]`;
      const malformed = referenceInputProblems(input, host);
      if (malformed.length) problems.push(`${at}.input: ${malformed.join("; ")}`);
      const actual = transition(host, input);
      const visible = referenceVisibleEffects(actual.effects);
      if (!same(visible, expect.effects)) {
        problems.push(`${at}.effects: got ${stringifyAppHostJson(visible as unknown as Json)}, expected ${stringifyAppHostJson(expect.effects as unknown as Json)}`);
      }
      for (const [key, value] of Object.entries(expect.state ?? {})) {
        const got = (actual.host as unknown as Record<string, Json>)[key]!;
        if (!same(got, value)) problems.push(`${at}.state.${key}: got ${stringifyAppHostJson(got)}, expected ${stringifyAppHostJson(value as Json)}`);
      }
      host = actual.host;
    }
  }
  for (const rule of REFERENCE_RULES) if (!covered.has(rule)) problems.push(`coverage: no case covers ${rule}`);
  return problems;
}
