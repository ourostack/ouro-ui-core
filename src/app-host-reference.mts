import {
  APP_HOST_VERSION,
  FRONT_JOBS,
  messageProblems,
  packAppHost,
  parseAppHostCases,
  parseAppHostJson,
  replyProblems,
  replyTreeProblems,
  stringifyAppHostCase,
  stringifyAppHostJson,
  STORE_JOBS,
  unpackAppHostMessage,
  unpackAppHostReply,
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
// the lock goes. standard/hx/app-host.md has the rules in words.

export const APP_HOST_REFERENCE_VERSION = "3.3.0";
export const BRAIN_REPLY_TIMEOUT_MS = 10_000;
export const TAKEOVER_TIMEOUT_MS = 2_000;
/** A brain that has answered its start and lasts this long, or goes to the back or closes in good order, has started well. */
export const GOOD_START_MS = 60_000;
/** After this many bad starts in a row the host shows the app's own fallback. */
export const BAD_STARTS = 2;
export const REFERENCE_RULES = [
  "serialized-messages",
  "queued-message-order",
  "store-lock-conflict",
  "take-over-when-asked",
  "takeover-deadline",
  "back-capability",
  "opening-link-once",
  "wait-and-resume-unchanged",
  "restart-after-store-change",
  "old-work-never-reaches-a-new-brain",
  "back-lets-go-after-its-saves",
  "back-work-holds-the-lock",
  "time-up-lets-go",
  "errand-goes-after-its-saves",
  "errand-given-again-to-a-new-brain",
  "errands-wait-after-a-bad-start",
  "nothing-changes-without-the-lock",
  "job-answer-once",
  "cancel-waiting-answer",
  "timeout-stops-the-job",
  "bad-result-refused",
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
  "links-kept-when-nobody-can-take-them",
  "phone-calls-survive-a-crash",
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
  "one-system-page-in-front",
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
  /** How many brains have stopped with it. None if it's missing. */
  tries?: number;
}
/** An event waiting its turn, with the tree that was on the screen when the person acted, just as the app sent it. */
export interface ReferenceQueuedEvent {
  type: "queued-event";
  message: ReferenceEventMessage;
  drawn: ComposedNode;
}
/** A link or a push waiting its turn, and the id of the inbox entry it becomes if no brain can take it. */
export interface ReferenceQueuedCall {
  type: "queued-call";
  message: ReferenceCall;
  keepAs: string;
}
export type ReferenceCall = Extract<Message, { type: "device"; change: "link" | "push" }>;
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
  /** The link that opened the app, until a brain has answered a start that held it, and the inbox entry it becomes if none does. */
  openedWith: { link: string; keepAs: string; tries: number } | null;
  capabilities: string[];
  /** Starts in a row that haven't proved good, this one included. On a phone the host keeps it on disk, because a crash takes the app with it. */
  unprovedStarts: number;
  startedAt: Timestamp | null;
  queue: (Message | ReferenceQueuedEvent | ReferenceQueuedCall)[];
  active: Message | null;
  /** The message in flight, when it's a link or a push. */
  activeCall: ReferenceQueuedCall | null;
  activeMilliseconds: number;
  jobs: ReferenceOpenJob[];
  wakeAt: Timestamp | null;
  inbox: ReferenceInboxEntry[];
  /** Entries this brain has been given. */
  given: string[];
  /** Entries whose try was saved before this brain got them, because a crash leaves no time to. */
  counted: string[];
  /** Another tab has asked to carry on, and then this one has let go. */
  takeover: null | "asked" | "given";
  /** When it asked. The lock goes TAKEOVER_TIMEOUT_MS later at the latest. */
  takeoverAskedAt: Timestamp | null;
  /** What the brain last said: whether back does something on its screen. */
  canBack: boolean;
  /** Who the platform was last told has back. It has it itself until it's told otherwise. */
  backTold: "brain" | "platform";
  /** Somebody else has had the lock for a while, and the page for `store-in-use` is up. */
  lockBusy: boolean;
  inUsePage: boolean;
  /** The entry that the link or push in flight became when the app was put to sleep. It goes once the brain has answered. */
  keptInFlight: string | null;
  /** Entries the brain is done with, and the saves each still waits for. `answered`: it answered the link or push, and never named the entry. */
  leaving: { entry: string; saves: string[]; generation: number; answered: boolean }[];
  /** The newest tree that passed its check: what is on the screen, and what events are checked against. */
  tree: ComposedNode | null;
  /** The newest typing sent for each field, so a repeat of it isn't sent once the field has gone. */
  lastWords: Record<string, string>;
}

/** What a host reads beside the brain's files, each time it gets the lock: another process may have changed all of it. */
export interface ReferenceStore {
  revision: number;
  unprovedStarts: number;
  inbox: ReferenceInboxEntry[];
}

export type ReferenceInput =
  | { type: "open"; platform: ReferencePlatform; now: Timestamp; lock: "acquired"; store: ReferenceStore; start: Start; keepAs?: string; inBack?: boolean }
  // Without the lock it reads nothing, and leaves what it was opened for in the inbox.
  | { type: "open"; platform: ReferencePlatform; now: Timestamp; lock: "busy"; start: Start; errand?: ReferenceInboxEntry; inBack?: boolean }
  // Another process has the lock, and hasn't let it go for a second.
  | { type: "lock-busy"; now: Timestamp }
  | { type: "lock-acquired"; now: Timestamp; store: ReferenceStore; start: Start }
  // `keepAs` comes with every link and push, and with an `open` that has a link: the inbox entry it becomes if no brain can take it.
  // Never a back: that is its own input, because the host decides who gets it.
  | { type: "message"; message: Exclude<Extract<Message, { type: "life" | "device" }>, { change: "back" }>; keepAs?: string }
  | { type: "back"; now: Timestamp }
  | { type: "event"; message: ReferenceEventMessage; drawn: ComposedNode }
  // `generation` says which brain it came from: a dropped one can still be talking.
  | { type: "reply"; reply: unknown; generation: number; now: Timestamp }
  | { type: "job-result"; id: string; generation: number; answer: ReferenceAnswer; now: Timestamp }
  | { type: "job-timeout"; id: string; generation: number; now: Timestamp }
  // Another process has put an entry in the inbox.
  | { type: "inbox-arrived"; entry: ReferenceInboxEntry; now: Timestamp }
  | { type: "brain-fault"; generation: number; now: Timestamp; start: Start }
  // Another tab asks to carry on there; and, in a tab that shows `store-in-use`, a person chose to carry on here.
  | { type: "takeover-asked"; now: Timestamp }
  | { type: "carry-on"; now: Timestamp }
  // The platform is about to put the app to sleep.
  | { type: "time-up"; now: Timestamp }
  // `ran` is how many milliseconds the app has been running since the last clock input, or since the message in flight
  // was sent if that's later. Time asleep isn't in it. `start` is for the brain that replaces one that never replied.
  | { type: "clock"; now: Timestamp; ran: number; start: Start };

export type ReferenceEffect =
  | { type: "lock"; action: "acquire" | "release" | "wait" }
  | { type: "inbox"; action: "append" | "count" | "delete"; entry: ReferenceInboxEntry }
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
  | { type: "ask-takeover" }
  // Who has back from now on. Android needs it before a finger starts to drag.
  | { type: "back-goes-to"; to: "brain" | "platform" }
  | { type: "platform-back" }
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
/** One message or reply, whole and as it travels. With `only: "reads"` it's never packed that way; `refused` ones are read, then fail their check. */
export interface ReferencePacket {
  why: string;
  to: "brain" | "host";
  /** The kind of the job an answer is for. */
  answers?: string;
  only?: "reads" | "refused";
  value: unknown;
  json: Json;
  /** In base64. */
  bytes: string[];
}

export interface ReferenceCases {
  version: string;
  packets: ReferencePacket[];
  /** The app's own screen parts, for `screenCatalog`, that the cases' trees use beside Ouro's. */
  parts?: Record<string, ScreenPart>;
  cases: ReferenceCase[];
}
export type ReferenceTransition = (host: ReferenceHost, input: ReferenceInput) => ReferenceStep;

/** What a person or a server sent the app for, which is worth waking for. A changed text size isn't. */
const isCall = (message: Message): message is ReferenceCall => message.type === "device" && (message.change === "link" || message.change === "push");
const JOB_KINDS = ["request", "file-read", "file-write", "file-delete", "file-list", "setting-read", "setting-write", "setting-delete", "key-read", "key-write", "key-delete", "random", "action", "share", "compose"];
const clone = <T,>(value: T): T => structuredClone(value);
const since = (now: Timestamp, then: Timestamp): bigint => BigInt(now) - BigInt(then);
const same = (left: unknown, right: unknown): boolean => left !== undefined && right !== undefined && stringifyAppHostCase(left) === stringifyAppHostCase(right);
const isSave = (job: ReferenceJob): boolean => (STORE_JOBS as readonly string[]).includes(job.kind);
const opensPage = (job: ReferenceJob): boolean => (FRONT_JOBS as readonly string[]).includes(job.kind);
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
    unprovedStarts: 0, startedAt: null, queue: [], active: null, activeCall: null, activeMilliseconds: 0, jobs: [], wakeAt: null,
    inbox: [], given: [], counted: [], takeover: null, takeoverAskedAt: null, canBack: false, backTold: "platform", lockBusy: false, inUsePage: false, keptInFlight: null, leaving: [], tree: null, lastWords: {},
  };
}

export function createStart(now: Timestamp, seed: Uint8Array, link: string | null = null): Start {
  return {
    v: APP_HOST_VERSION, now, type: "start", capabilities: [], link, seed,
    device: { timeZone: { name: "UTC", from: -8640000000000000, until: 8640000000000000, offsetSeconds: 0, transitions: [] }, firstDayOfWeek: 7, language: "en", network: "online", textSize: 1, reducedMotion: false },
  };
}

const findJob = (host: ReferenceHost, id: string, generation: number) =>
  host.jobs.find((item) => item.job.id === id && item.generation === generation);

/** Problems in what the kit itself hands the host. A reply is checked part by part in `takeReply`, and a job's result where it's used. */
export function referenceInputProblems(input: ReferenceInput): string[] {
  switch (input.type) {
    case "open":
      return [...messageProblems(input.start), ...(input.start.link !== null && !(input.lock === "acquired" ? input.keepAs : input.errand) ? ["open: a link needs an id for the inbox"] : [])];
    case "lock-acquired":
    case "brain-fault":
    case "clock":
      return messageProblems(input.start);
    case "message":
      return [...messageProblems(input.message), ...((input.message as Message).type === "device" && (input.message as { change: string }).change === "back" ? ["message: back is an input of its own"] : []), ...(isCall(input.message) && !input.keepAs ? ["keepAs: a link or a push needs an id for the inbox"] : [])];
    case "event":
      return messageProblems(input.message);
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

/** An errand goes once every save it waits for has landed. When one didn't, the entry stays. */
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
  if (host.lock !== "held") return;
  for (const { entry: id } of host.leaving.filter((l) => l.saves.length === 0)) {
    const entry = host.inbox.find((e) => e.id === id);
    if (entry) effects.push({ type: "inbox", action: "delete", entry });
    host.inbox = host.inbox.filter((e) => e.id !== id);
  }
  host.leaving = host.leaving.filter((l) => l.saves.length > 0);
};

const clearStarts = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  if (host.lock !== "held") return;
  host.startedAt = null;
  if (host.unprovedStarts === 0) return;
  host.unprovedStarts = 0;
  if (host.platform === "phone") effects.push({ type: "persist-starts", count: 0 });
};

/** Only a brain that is still there, and has answered its start, has started well. */
const startedWell = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  if (host.loadedRevision !== null && host.active?.type !== "start") clearStarts(host, effects);
};

/** A time before it was asked means the device's clock was set back, and then nobody knows how long it has been. */
const takeoverIsDue = (now: Timestamp, askedAt: Timestamp): boolean => since(now, askedAt) >= BigInt(TAKEOVER_TIMEOUT_MS) || since(now, askedAt) < 0n;

const lastedAMinute = (host: ReferenceHost, now: Timestamp): boolean => host.startedAt !== null && since(now, host.startedAt) >= BigInt(GOOD_START_MS);

const askForLock = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  if (host.lock !== "released") return;
  host.lock = "waiting";
  effects.push({ type: "lock", action: "acquire" });
};

/** An app that has let go in the back takes the lock again for this. */
const wakeForWork = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  if (host.lock !== "released") return;
  if (!host.inForeground) host.backWork = true;
  askForLock(host, effects);
};

const count = (entry: ReferenceInboxEntry, more: 1 | -1, effects: ReferenceEffect[]): void => {
  entry.tries = (entry.tries ?? 0) + more;
  effects.push({ type: "inbox", action: "count", entry: clone(entry) });
};

/** Like a press, a waiting back goes with its screen. Done later, it could take a person somewhere they never asked to go. One already sent is the brain's to answer. */
const forgetBacks = (host: ReferenceHost): void => {
  host.queue = host.queue.filter((item) => item.type !== "device" || item.change !== "back");
};

const showInUse = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  forgetBacks(host);
  host.inUsePage = true;
  effects.push({ type: "fallback", reason: "store-in-use" }, { type: "offer-takeover" });
};

const busyWith = (host: ReferenceHost, id: string): boolean => host.active?.type === "errand" && host.active.id === id || host.keptInFlight === id;

/** A brain that hasn't stopped did no harm with what it isn't still busy with. */
const takeBackTries = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  if (host.lock === "held") for (const entry of host.inbox) if (host.counted.includes(entry.id) && !busyWith(host, entry.id)) count(entry, -1, effects);
};

const letGo = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  forgetBacks(host);
  host.takeoverAskedAt = null;
  host.backWork = false;
  host.lockBusy = false;
  // It ended in good order, so what it was given did no harm, except perhaps what it's still busy with.
  takeBackTries(host, effects);
  // What it's still busy with keeps its count until the brain answers, so one brain never counts twice.
  host.counted = host.counted.filter((id) => busyWith(host, id));
  // Letting go also takes back a request that hasn't been met.
  if (host.lock !== "released") effects.push({ type: "lock", action: "release" });
  host.lock = "released";
  if (host.takeover !== null && !ended(host)) {
    host.takeover = "given";
    showInUse(host, effects);
    // A person who came back to this tab gets it when the other one closes. It asks nobody to let go.
    if (host.inForeground) askForLock(host, effects);
  }
};

const gotLock = (host: ReferenceHost, store: ReferenceStore, effects: ReferenceEffect[]): void => {
  host.lock = "held";
  host.lockBusy = false;
  host.revision = store.revision;
  host.inbox = clone(store.inbox);
  // A phone's waiting links and pushes are in the inbox, where another process may have dealt with them meanwhile.
  if (host.platform === "phone") host.queue = host.queue.filter((item) => item.type !== "queued-call" || host.inbox.some((entry) => entry.id === item.keepAs && mayGive(entry)));
  // In a browser the host outlives its brain, so it counts for itself: a page reloaded in a hurry isn't a bad start.
  if (host.platform === "phone") host.unprovedStarts = store.unprovedStarts;
  // Another process has changed what this brain read, so it's out of date.
  if (host.loadedRevision !== null && host.loadedRevision !== store.revision) {
    const closing = isClosing(host);
    forgetBrain(host, effects);
    if (closing) leave(host, effects);
  }
  clearInbox(host, effects);
  if (!ended(host) && host.loadedRevision === null && host.unprovedStarts >= BAD_STARTS) showFallback(host, "bad-starts", effects);
};

const refuse = (message: ReferenceEventMessage): ReferenceEffect => ({ type: "refuse-event", id: message.id, event: message.event });
const refuseWaitingEvents = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  for (const item of host.queue) if (item.type === "queued-event") effects.push(refuse(item.message));
  host.queue = host.queue.filter((item) => item.type !== "queued-event");
};

/** No brain here can take these, so they go in the inbox for the next one. That needs no lock. A phone's are there already. */
const keepWaitingCalls = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  if (host.platform === "web") {
    if (host.openedWith !== null) effects.push(keep({ change: "link", value: host.openedWith.link }, host.openedWith.keepAs, host.openedWith.tries));
    for (const item of host.queue) if (item.type === "queued-call") effects.push(keep(item.message, item.keepAs));
  }
  host.openedWith = null;
  host.queue = host.queue.filter((item) => item.type !== "queued-call");
};
/** The app may be ended in its sleep, so what the brain hasn't answered yet goes in the inbox too, and out again if it does answer. */
const keepCallInFlight = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  if (host.platform === "phone") {
    host.activeCall = null;
    return;
  }
  const id = host.activeCall?.keepAs ?? host.openedWith?.keepAs;
  if (host.active === null || id === undefined) return;
  if (host.activeCall !== null) effects.push(keep(host.activeCall.message, id));
  host.activeCall = null;
  host.keptInFlight = id;
  host.given.push(id);
};
const keep = (message: { change: "link" | "push"; value: Json }, id: string, tries = 0): Extract<ReferenceEffect, { type: "inbox" }> =>
  ({ type: "inbox", action: "append", entry: { id, value: { [message.change]: message.value }, ...(tries > 0 ? { tries } : {}) } });

/** A phone writes a link or a push down the moment it comes, so a crash can't lose it. */
const keepOnArrival = (host: ReferenceHost, message: { change: "link" | "push"; value: Json }, id: string, effects: ReferenceEffect[]): void => {
  const effect = keep(message, id);
  effects.push(effect);
  host.inbox.push(clone(effect.entry));
};

const eventCounts = (host: ReferenceHost, { message, drawn }: ReferenceQueuedEvent): boolean => {
  if (host.tree === null) return false;
  const { v: _v, now: _now, type: _type, ...event } = message;
  const words = event.event === "change" && typeof event.value?.edit === "number" ? stringifyAppHostJson(event.value as Json) : null;
  const here = holds(host.tree, event.id);
  // What a person typed in a field that has gone still counts, but once, checked against the tree that held it.
  if (!here && (words === null || words === host.lastWords[event.id])) return false;
  if (screenEventProblems(host.catalog, here ? host.tree : drawn, event, drawn).length > 0) return false;
  if (words !== null) host.lastWords[event.id] = words;
  return true;
};

/** Forget everything that belonged to the old brain. Its saves run on; what a person or the system did waits for the new one. */
const forgetBrain = (host: ReferenceHost, effects: ReferenceEffect[], stopped = false): void => {
  if (host.loadedRevision === null) return;
  forgetBacks(host);
  effects.push({ type: "drop-brain", generation: host.generation });
  if (host.active?.type === "event") effects.push(refuse(host.active));
  for (const item of host.jobs) {
    if (item.state === "running" && isSave(item.job)) item.state = "finishing";
    else if (item.state === "running") cancel(host, item, effects, null);
    else if (item.state !== "finishing") item.state = "ended";
  }
  host.queue = host.queue.filter((item) => item.type === "queued-event" || item.type === "queued-call" || item.type === "device" || item.type === "life");
  if (!stopped) takeBackTries(host, effects);
  if (stopped) {
    // A phone's is in the inbox already, its try counted.
    if (host.activeCall !== null && host.platform === "web") {
      // It may be what stopped it, so it waits its turn among the errands.
      const effect = keep(host.activeCall.message, host.activeCall.keepAs, 1);
      effects.push(effect);
      host.inbox.push(clone(effect.entry));
    }
    if (host.openedWith !== null && host.active?.type === "start") host.openedWith.tries++;
    if (host.lock === "held") for (const entry of host.inbox) if (host.given.includes(entry.id) && !host.counted.includes(entry.id)) count(entry, 1, effects);
    host.backWork = false;
  } else if (host.activeCall !== null) host.queue.unshift(host.activeCall);
  host.active = null;
  host.activeCall = null;
  host.keptInFlight = null;
  host.loadedRevision = null;
  host.canBack = false;
  host.startedAt = null;
  host.wakeAt = null;
  host.given = [];
  host.counted = [];
  // It answered these, but what it learned from them went with it.
  host.leaving = host.leaving.filter((l) => !l.answered);
  host.lastWords = {};
};

const showFallback = (host: ReferenceHost, reason: "version" | "brain-stopped" | "bad-starts", effects: ReferenceEffect[]): void => {
  // A brain that says it can't run has answered, so it isn't busy with the link that opened the app.
  if (reason === "version") host.keptInFlight = null;
  forgetBrain(host, effects);
  refuseWaitingEvents(host, effects);
  keepWaitingCalls(host, effects);
  host.queue = [];
  host.phase = "fallback";
  effects.push({ type: "fallback", reason });
  // The next launch tries again: an app that never got past its fallback could never be mended by an update to its data.
  if (reason !== "brain-stopped") clearStarts(host, effects);
};

/** Nothing starts or is sent again: the app is on its way out, or its fallback is showing. */
const ended = (host: ReferenceHost): boolean => host.phase === "closing" || host.phase === "stopped" || host.phase === "fallback";

const isClosing = (host: ReferenceHost): boolean => [host.active, ...host.queue].some((m) => m?.type === "life" && m.state === "closing");
/** Close with no brain: none starts just to be told. */
const leave = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  forgetBrain(host, effects);
  refuseWaitingEvents(host, effects);
  keepWaitingCalls(host, effects);
  host.queue = [];
  host.phase = "closing";
};

const brainStopped = (host: ReferenceHost, now: Timestamp, effects: ReferenceEffect[]): void => {
  // Its last reply has come, or it never had one: either way it's no longer needed.
  if (ended(host) || host.loadedRevision === null) return;
  if (lastedAMinute(host, now)) startedWell(host, effects);
  const closing = isClosing(host);
  forgetBrain(host, effects, true);
  if (!closing && host.unprovedStarts < BAD_STARTS && host.platform === "web") {
    refuseWaitingEvents(host, effects);
    return;
  }
  if (closing) leave(host, effects);
  else showFallback(host, host.unprovedStarts >= BAD_STARTS ? "bad-starts" : "brain-stopped", effects);
};

// ---------------------------------------------------------------------------------------------------------------
// What happens next
// ---------------------------------------------------------------------------------------------------------------

/** An errand that two brains stopped with waits for an update of the app. */
const mayGive = (entry: ReferenceInboxEntry): boolean => (entry.tries ?? 0) < 2;

const backIsTheBrains = (host: ReferenceHost): boolean => host.canBack && !ended(host) && !host.inUsePage && !isClosing(host);
/** The platform hears who has back as soon as that changes, before anybody goes back. */
const settleBack = (host: ReferenceHost, effects: ReferenceEffect[]): void => {
  const to = backIsTheBrains(host) ? "brain" : "platform";
  if (to !== host.backTold) effects.push({ type: "back-goes-to", to });
  host.backTold = to;
};

const phaseOfLock = ({ lock }: ReferenceHost): ReferenceHost["phase"] => lock === "held" ? "running" : lock === "waiting" ? "waiting" : "background";

/** Send the next message, start a new brain, let the lock go or stop, whichever is due. Nothing else decides those. */
const settle = (host: ReferenceHost, now: Timestamp, effects: ReferenceEffect[]): void => {
  if (!ended(host)) host.phase = phaseOfLock(host);
  const running = host.jobs.filter((item) => item.state === "running" || item.state === "finishing");
  if (host.phase === "fallback") {
    if (!running.length) letGo(host, effects);
    return;
  }
  if (host.phase === "closing") {
    if (running.length) return;
    if (host.loadedRevision !== null) effects.push({ type: "drop-brain", generation: host.generation });
    startedWell(host, effects);
    host.loadedRevision = null;
    host.phase = "stopped";
    letGo(host, effects);
    return;
  }
  if (host.lock === "held" && host.takeover === "given" && host.inForeground) host.takeover = null;
  if (host.lock === "held" && host.inUsePage) {
    // The app is back here, so its screen is too.
    host.inUsePage = false;
    if (host.tree !== null) effects.push({ type: "draw", tree: clone(host.tree) });
  }
  if (host.lock !== "held" || host.active !== null) return;

  if (host.loadedRevision === null && (host.inForeground || host.backWork || host.queue.length > 0 || host.inbox.some(mayGive))) {
    // A new brain reads what was saved, so the old one's saves end first.
    if (host.nextStart === null || running.some((item) => item.state === "finishing")) return;
    const start: Start = { ...clone(host.nextStart), now, link: host.openedWith?.link ?? null };
    host.generation++;
    host.loadedRevision = host.revision;
    host.capabilities = start.capabilities;
    host.nextStart = null;
    host.startedAt = now;
    host.unprovedStarts++;
    if (host.platform === "phone") effects.push({ type: "persist-starts", count: host.unprovedStarts });
    if (!host.inForeground) host.backWork = true;
    // A start doesn't say where the app is, so a brain born in the back hears it next.
    if (!host.inForeground && !host.queue.some((item) => item.type === "life")) {
      host.queue.unshift({ v: APP_HOST_VERSION, now, type: "life", state: "background" });
    }
    host.queue.unshift(start);
  }

  while (true) {
    if (host.queue.length === 0) {
      const errand = nextErrand(host);
      if (errand) {
        host.given.push(errand.id);
        if (host.platform === "phone") {
          host.counted.push(errand.id);
          count(errand, 1, effects);
        }
        host.queue.push({ v: APP_HOST_VERSION, now, type: "errand", id: errand.id, value: errand.value });
      } else {
        // Nothing to say and nothing to wait for: an app in the back lets go.
        if ((host.inForeground && host.takeover !== "asked") || running.some((item) => item.holdsLock || item.state === "finishing")) return;
        startedWell(host, effects);
        // Errands that waited for this start to prove good can go now.
        if (nextErrand(host)) continue;
        letGo(host, effects);
        host.phase = phaseOfLock(host);
        return;
      }
    }
    const next = host.queue.shift()!;
    if (next.type === "queued-event") {
      // Its turn has come, and every reply before it has changed the screen by now.
      if (!eventCounts(host, next)) {
        effects.push(refuse(next.message));
        continue;
      }
    }
    host.active = next.type === "queued-event" || next.type === "queued-call" ? next.message : next;
    host.activeCall = next.type === "queued-call" ? next : null;
    const call = next.type === "queued-call" ? next.keepAs : next.type === "start" ? host.openedWith?.keepAs : undefined;
    if (host.platform === "phone" && call !== undefined) {
      // Its try is counted before it's given, as an errand's is.
      const entry = host.inbox.find((item) => item.id === call)!;
      host.keptInFlight = call;
      host.given.push(call);
      host.counted.push(call);
      count(entry, 1, effects);
    }
    if (next.type === "answer") {
      const item = findJob(host, next.id, host.generation);
      if (item) item.state = "answer-delivered";
    }
    if (!host.inForeground && (next.type === "wake" || next.type === "errand" || next.type === "queued-call")) host.backWork = true;
    host.activeMilliseconds = 0;
    effects.push({ type: "send", message: host.active, generation: host.generation });
    return;
  }
};

/** After a bad start errands wait until this one has proved good, so an errand that stops the brain can't keep the app shut. */
const nextErrand = (host: ReferenceHost): ReferenceInboxEntry | undefined =>
  host.loadedRevision === null || host.unprovedStarts > 1 ? undefined : host.inbox.find((entry) => !host.given.includes(entry.id) && mayGive(entry));

// ---------------------------------------------------------------------------------------------------------------
// A reply
// ---------------------------------------------------------------------------------------------------------------

/** Each part stands on its own: one that fails its check is reported and left out, and the rest counts. */
const soundParts = (host: ReferenceHost, reply: Record<string, unknown>, now: Timestamp, effects: ReferenceEffect[]): Omit<NormalReply, "jobs"> & { jobs: ReferenceJob[]; jobLeftOut: boolean } => {
  const sound: Record<string, unknown> = { v: APP_HOST_VERSION };
  const jobs: ReferenceJob[] = [];
  let jobLeftOut = false;
  const check = (part: Record<string, unknown>): boolean => {
    const problems = replyProblems({ v: APP_HOST_VERSION, ...part });
    if (problems.length) effects.push({ type: "report", reason: problems.join("; ") });
    return problems.length === 0;
  };
  for (const [key, value] of Object.entries(reply)) {
    if (key === "v") continue;
    if (key !== "jobs" || !Array.isArray(value)) {
      if (check({ [key]: value })) sound[key] = value;
      else if (key === "jobs") jobLeftOut = true;
      continue;
    }
    for (const job of value) {
      const id = isObject(job) && typeof job.id === "string" && job.id.trim() ? job.id : null;
      if (id !== null && (findJob(host, id, host.generation) || jobs.some((j) => j.id === id))) {
        effects.push({ type: "report", reason: `job ${id} has had its answer promised already` });
        jobLeftOut = true;
        continue;
      }
      if (check({ jobs: [job] })) {
        jobs.push(job as ReferenceJob);
        continue;
      }
      jobLeftOut = true;
      if (id !== null) {
        // The brain may be waiting for it, so it hears that it won't happen.
        const item: ReferenceOpenJob = { job: { id, kind: "", input: null }, generation: host.generation, state: "ended", holdsLock: false };
        host.jobs.push(item);
        answer(host, item, { ok: false, error: "refused" }, now);
      }
    }
  }
  return { ...(sound as Omit<NormalReply, "jobs">), jobs, jobLeftOut };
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
  host.activeCall = null;
  if (active.type === "start") host.openedWith = null;
  // Answering a link or a push is being done with it, wherever it's kept.
  const kept = host.keptInFlight === null ? [] : [host.keptInFlight];
  host.keptInFlight = null;
  if (active.type === "answer") {
    const item = findJob(host, active.id, host.generation);
    if (item) item.state = "ended";
  }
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
    if (reply.canBack !== undefined) host.canBack = reply.canBack;
    if (reply.tree) {
      // A field that comes back counts on from its tree's edit, so it can send the same words with the same number again.
      const before = host.tree;
      host.lastWords = Object.fromEntries(Object.entries(host.lastWords).filter(([id]) => !holds(reply.tree!, id) || (before !== null && holds(before, id))));
      host.tree = clone(reply.tree);
      // While the page for `store-in-use` is up, the screen waits for the lock.
      if (!host.inUsePage) effects.push({ type: "draw", tree: clone(reply.tree) });
    }
    if (reply.focus !== undefined) {
      if (host.tree !== null && holds(host.tree, reply.focus)) effects.push({ type: "focus", id: reply.focus });
      else effects.push({ type: "report", reason: `focus ${reply.focus} is not on the screen` });
    }
    if (reply.say !== undefined) effects.push({ type: "say", words: reply.say });
  }

  for (const job of reply.jobs) {
    const item: ReferenceOpenJob = {
      job: clone(job), generation: host.generation, state: "ended",
      holdsLock: isSave(job) || host.backWork,
    };
    host.jobs.push(item);
    const refusal: JobError | null =
      !JOB_KINDS.includes(job.kind) && !(job.kind.startsWith("App.") && host.capabilities.includes(job.kind)) ? "unsupported"
      : opensPage(job) && (!host.inForeground || host.inUsePage || host.jobs.some((open) => open.state === "running" && opensPage(open.job))) ? "refused"
      : isSave(job) && host.lock !== "held" ? "locked"
      : closing && job.finish !== true && !isSave(job) ? "cancelled"
      : null;
    if (refusal !== null) {
      answer(host, item, { ok: false, error: refusal }, now);
      continue;
    }
    item.state = "running";
    effects.push({ type: "start-job", job: clone(job), generation: host.generation });
  }
  for (const id of reply.cancel ?? []) {
    const item = findJob(host, id, host.generation);
    if (item) cancel(host, item, effects, now);
  }
  // The brain may say it's done while a save still runs, or before it has heard that one failed.
  const running = host.jobs.filter((item) => item.generation === host.generation && isSave(item.job) && item.state === "running").map((item) => item.job.id);
  const failed = reply.jobLeftOut || host.queue.some((m) => m.type === "answer" && !m.result.ok && host.jobs.some((item) => item.job.id === m.id && item.generation === host.generation && isSave(item.job)));
  for (const id of [...kept, ...(reply.errandsDone ?? [])]) {
    if (!kept.includes(id) && !host.inbox.some((e) => e.id === id) || !host.given.includes(id)) effects.push({ type: "report", reason: `no errand ${id} was given` });
    else if (!failed) {
      host.leaving = host.leaving.filter((l) => l.entry !== id);
      host.leaving.push({ entry: id, saves: [...running], generation: host.generation, answered: kept.includes(id) });
    }
  }
  clearInbox(host, effects);

  if (closing) {
    // Nobody is left to hear an answer.
    for (const item of host.jobs) {
      if (item.state === "running" && (item.job.finish !== true || opensPage(item.job)) && !isSave(item.job)) cancel(host, item, effects, null);
    }
    refuseWaitingEvents(host, effects);
    keepWaitingCalls(host, effects);
    host.queue = [];
  }
};

/** Stop what holds the lock and let go at once: iOS ends an app that sleeps with a lock. */
const stopAndLetGo = (host: ReferenceHost, now: Timestamp, effects: ReferenceEffect[]): void => {
  for (const item of host.jobs) {
    if ((item.state === "running" && (item.holdsLock || ended(host))) || item.state === "finishing") cancel(host, item, effects, now);
  }
  if (isClosing(host)) leave(host, effects);
  if (ended(host)) return;
  keepCallInFlight(host, effects);
  keepWaitingCalls(host, effects);
  startedWell(host, effects);
  letGo(host, effects);
};

// ---------------------------------------------------------------------------------------------------------------
// One step
// ---------------------------------------------------------------------------------------------------------------

export function stepReferenceHost(previous: ReferenceHost, input: ReferenceInput): ReferenceStep {
  const host = clone(previous);
  const effects: ReferenceEffect[] = [];
  const now = input.type === "message" || input.type === "event" ? input.message.now : input.now;
  const problems = referenceInputProblems(input);
  if (problems.length) {
    effects.push({ type: "report", reason: problems.join("; ") });
    return { host, effects };
  }
  if ("start" in input && input.start !== undefined) host.nextStart = clone(input.start);

  switch (input.type) {
    case "open": {
      host.platform = input.platform;
      host.inForeground = !input.inBack;
      host.backWork = !host.inForeground;
      if (input.lock === "busy") {
        host.lock = "waiting";
        effects.push({ type: "lock", action: "wait" });
        if (input.errand) {
          // What it was opened for is in the inbox now, so it reaches the brain from there and only from there.
          effects.push({ type: "inbox", action: "append", entry: clone(input.errand) });
        }
        host.lockBusy = true;
        showInUse(host, effects);
        break;
      }
      effects.push({ type: "lock", action: "acquire" });
      if (input.start.link !== null) host.openedWith = { link: input.start.link, keepAs: input.keepAs!, tries: 0 };
      if (input.start.link !== null && host.platform === "phone") {
        keepOnArrival(host, { change: "link", value: input.start.link }, input.keepAs!, effects);
        gotLock(host, { ...input.store, inbox: [...input.store.inbox, ...host.inbox] }, effects);
      } else gotLock(host, input.store, effects);
      break;
    }
    case "lock-busy":
      if (ended(host) || host.lock !== "waiting") break;
      host.lockBusy = true;
      if (host.inForeground && !host.inUsePage) showInUse(host, effects);
      break;
    case "lock-acquired":
      if (host.lock === "held") {
        effects.push({ type: "report", reason: "it has the lock already" });
        break;
      }
      if (host.lock === "released") {
        // It came as the host was taking its request back.
        effects.push({ type: "lock", action: "release" });
        break;
      }
      gotLock(host, input.store, effects);
      break;
    case "message": {
      const { message } = input;
      if (message.type === "life") host.inForeground = message.state === "foreground";
      if (isCall(message) && host.platform === "phone") keepOnArrival(host, message, input.keepAs!, effects);
      if (ended(host)) {
        if (isCall(message) && host.platform === "web") effects.push(keep(message, input.keepAs!));
        break;
      }
      if (isCall(message) && isClosing(host) && host.lock !== "held") {
        if (host.platform === "web") effects.push(keep(message, input.keepAs!));
        break;
      }
      if (isCall(message)) {
        host.queue.push({ type: "queued-call", message: clone(message), keepAs: input.keepAs! });
        wakeForWork(host, effects);
        break;
      }
      host.queue.push(clone(message));
      if (message.type !== "life") break;
      if (host.inForeground) host.backWork = false;
      if (message.state === "closing" && host.lock !== "held") keepWaitingCalls(host, effects);
      if (message.state === "closing" && host.loadedRevision === null) leave(host, effects);
      else if (message.state !== "background") askForLock(host, effects);
      if (host.inForeground && host.lockBusy && !host.inUsePage) showInUse(host, effects);
      break;
    }
    case "back":
      if (!backIsTheBrains(host)) effects.push({ type: "platform-back" });
      else host.queue.push({ v: APP_HOST_VERSION, now, type: "device", change: "back" });
      break;
    case "event":
      if (ended(host)) effects.push(refuse(input.message));
      else host.queue.push({ type: "queued-event", message: clone(input.message), drawn: clone(input.drawn) });
      break;
    case "reply":
      if (input.generation !== host.generation || host.loadedRevision === null) break;
      takeReply(host, input.reply, now, effects);
      break;
    case "job-result":
    case "job-timeout": {
      const item = findJob(host, input.id, input.generation);
      if (!item || (item.state !== "running" && item.state !== "finishing")) break;
      let result: ReferenceAnswer = { ok: false, error: "timed-out" };
      if (input.type === "job-timeout") effects.push({ type: "cancel-job", id: input.id, generation: input.generation });
      else {
        const wrong = messageProblems({ v: APP_HOST_VERSION, now, type: "answer", id: input.id, result: input.answer }, item.job);
        // The brain is waiting and the save is over, whatever the kit made of it.
        if (wrong.length) effects.push({ type: "report", reason: wrong.join("; ") });
        result = wrong.length ? { ok: false, error: "refused" } : clone(input.answer);
      }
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
      if (input.generation !== host.generation) break;
      brainStopped(host, now, effects);
      break;
    case "takeover-asked":
      // Locks are given in order, so one that was already waiting goes behind the tab where somebody tapped.
      if (host.lock === "waiting") effects.push({ type: "lock", action: "release" }, { type: "lock", action: "acquire" });
      if (host.lock !== "held" || host.takeoverAskedAt !== null) break;
      host.takeoverAskedAt = now;
      // One that is closing or shows its fallback lets go by itself, and has no brain to tell. The limit still counts.
      if (ended(host)) break;
      host.takeover = "asked";
      host.inForeground = false;
      host.queue.push({ v: APP_HOST_VERSION, now, type: "life", state: "background" });
      break;
    case "carry-on":
      if (ended(host) || host.lock === "held") break;
      if (!host.inForeground) host.queue.push({ v: APP_HOST_VERSION, now, type: "life", state: "foreground" });
      host.inForeground = true;
      host.backWork = false;
      askForLock(host, effects);
      effects.push({ type: "ask-takeover" });
      break;
    case "time-up":
      if (host.inForeground || host.lock === "released") break;
      stopAndLetGo(host, now, effects);
      break;
    case "clock":
      if (host.active !== null) host.activeMilliseconds += input.ran;
      if (host.takeoverAskedAt !== null && takeoverIsDue(now, host.takeoverAskedAt)) {
        // Somebody is waiting in the other tab, so this one lets go even if it has come to the front again.
        stopAndLetGo(host, now, effects);
        break;
      }
      if (host.active !== null) {
        if (host.activeMilliseconds >= BRAIN_REPLY_TIMEOUT_MS) {
          brainStopped(host, now, effects);
          break;
        }
      }
      if (lastedAMinute(host, now)) startedWell(host, effects);
      if (host.wakeAt === null || since(now, host.wakeAt) < 0n) break;
      host.wakeAt = null;
      host.queue.push({ v: APP_HOST_VERSION, now, type: "wake" });
      wakeForWork(host, effects);
      break;
  }
  settle(host, now, effects);
  settleBack(host, effects);
  return { host, effects };
}

// ---------------------------------------------------------------------------------------------------------------
// The cases
// ---------------------------------------------------------------------------------------------------------------

function packetProblems({ why, to, answers, only, value, json, bytes }: ReferencePacket): string[] {
  const problems: string[] = [];
  const list = bytes.map((text) => parseAppHostCases(`{"$bytes":${JSON.stringify(text)}}`) as Uint8Array);
  const expect = (what: string, got: unknown, wanted: unknown) => {
    if (!same(got, wanted)) problems.push(`packet "${why}": ${what} gave ${stringifyAppHostCase(got)}, expected ${stringifyAppHostCase(wanted)}`);
  };
  const packet = { json: stringifyAppHostJson(json), bytes: list };
  const read = to === "host" ? unpackAppHostReply(packet) : unpackAppHostMessage(packet, answers);
  expect("reading it", read, value);
  if (only === undefined) {
    const packed = packAppHost(value as Message);
    expect("packing it", [parseAppHostJson(packed.json), packed.bytes], [json, list]);
  }
  const wrong = to === "host" ? replyProblems(read) : messageProblems(read, answers === undefined ? undefined : { id: "a", kind: answers, input: {} });
  if (wrong.length > 0 !== (only === "refused")) problems.push(`packet "${why}": ${wrong.join("; ") || "nothing refused it"}`);
  return problems;
}

/** Mismatches are returned rather than thrown, so build can stop before copying a drifted vector to dist. */
export function checkReferenceCases(cases: ReferenceCases, transition: ReferenceTransition = stepReferenceHost): string[] {
  const problems: string[] = [];
  if (cases.version !== APP_HOST_REFERENCE_VERSION) problems.push(`cases.version: expected ${APP_HOST_REFERENCE_VERSION}, got ${cases.version}`);
  for (const packet of cases.packets) problems.push(...packetProblems(packet));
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
      const malformed = referenceInputProblems(input);
      if (malformed.length) problems.push(`${at}.input: ${malformed.join("; ")}`);
      const actual = transition(host, input);
      const visible = referenceVisibleEffects(actual.effects);
      if (!same(visible, expect.effects)) {
        problems.push(`${at}.effects: got ${stringifyAppHostCase(visible)}, expected ${stringifyAppHostCase(expect.effects)}`);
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
