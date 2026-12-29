import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import {
  checkReferenceCases,
  createReferenceHost,
  createStart,
  REFERENCE_RULES,
  stepReferenceHost,
  type ReferenceCases,
  type ReferenceInput,
  type ReferenceRule,
  type ReferenceTransition,
} from "../src/app-host-reference.mts";
import { parseAppHostJson } from "../src/app-host.mts";

const cases = parseAppHostJson(
  readFileSync(new URL("../standard/hx/app-host.cases.json", import.meta.url), "utf8"),
) as unknown as ReferenceCases;
const source = readFileSync(new URL("../src/app-host-reference.mts", import.meta.url), "utf8");

test("the reference host passes every case", () => assert.deepEqual(checkReferenceCases(cases), []));

test("a changed expectation and a rule with no case are both found", () => {
  const changed = structuredClone(cases);
  changed.cases[0]!.steps[0]!.expect.effects = [];
  assert.ok(checkReferenceCases(changed).some((problem) => problem.startsWith("messages-one-at-a-time[0].effects")));
  const uncovered = structuredClone(cases);
  for (const c of uncovered.cases) c.covers = c.covers.filter((rule) => rule !== "serialized-messages");
  assert.deepEqual(checkReferenceCases(uncovered), ["coverage: no case covers serialized-messages"]);
});

// Each one breaks a line of the reference host itself, the way a kit's host might get it wrong. A case that covers the
// rule has to notice. A rule can have several.
const BROKEN: [ReferenceRule, string, string][] = [
  ["serialized-messages", "if (host.active !== null) return;", ""],
  ["queued-message-order", "const next = host.queue.shift()!;", "const next = host.queue.pop()!;"],
  ["store-lock-conflict", `effects.push({ type: "fallback", reason: "store-in-use" }, { type: "offer-takeover" });`, ""],
  ["store-lock-conflict", "host.inbox = clone(store.inbox);", "host.inbox = [...host.inbox, ...clone(store.inbox)].slice(-1);"],
  ["opening-link-once", "          host.openedWith = null;\n          effects", "          effects"],
  ["opening-link-once", `if (active.type === "start") host.openedWith = null;`, ""],
  ["opening-link-once", "now, link: host.openedWith }", "now }"],
  ["wait-and-resume-unchanged", "host.loadedRevision !== null && host.loadedRevision !== store.revision", "host.loadedRevision !== null"],
  ["restart-after-store-change", "host.loadedRevision !== null && host.loadedRevision !== store.revision", "false"],
  ["old-work-never-reaches-a-new-brain", `(item) => item.type === "queued-event" || item.type === "device" || item.type === "life"`, "() => true"],
  ["old-work-never-reaches-a-new-brain", `else if (item.state === "running") cancel(host, item, effects, null);`, ""],
  ["back-lets-go-after-its-saves", "holdsLock: isSave(job) || host.backWork,", "holdsLock: host.backWork,"],
  ["back-lets-go-after-its-saves", "holdsLock: isSave(job) || host.backWork,", "holdsLock: true,"],
  ["back-lets-go-after-its-saves", "holdsLock: isSave(job) || host.backWork,", `holdsLock: job.kind === "file-write" || host.backWork,`],
  ["back-lets-go-after-its-saves", "host.inForeground || host.backWork || errand || host.queue.length > 0", "true"],
  ["back-lets-go-after-its-saves", `host.lock = "held";\n  host.revision`, `host.lock = "held";\n  host.inForeground = true;\n  host.revision`],
  ["back-work-holds-the-lock", "holdsLock: isSave(job) || host.backWork,", "holdsLock: isSave(job),"],
  ["time-up-lets-go", "(item.holdsLock || ended(host))) || ", "false) || "],
  ["time-up-lets-go", `isSave(job) && host.lock !== "held" ? "locked"`, `false ? "locked"`],
  ["time-up-lets-go", "      startedWell(host, effects);\n      letGo(host, effects);\n      break;", "      break;"],
  ["errand-goes-after-its-saves", "saves: [...saves], generation", "saves: [], generation"],
  ["errand-goes-after-its-saves", "saves: [...saves], generation", "saves: saves.slice(0, 1), generation"],
  ["errand-goes-after-its-saves", "everySaveStarted && saves.every", "true || saves.every"],
  ["errand-goes-after-its-saves", "  if (!landed) {\n    host.leaving = host.leaving.filter((l) => !waits(l));\n    return;\n  }\n", ""],
  ["errand-goes-after-its-saves", " || !host.given.includes(id)) effects", ") effects"],
  ["errand-given-again-to-a-new-brain", "  host.given = [];\n};", "};"],
  ["job-answer-once", `if (!item || (item.state !== "running" && item.state !== "finishing")) break;`, "if (!item) break;"],
  ["cancel-waiting-answer", `if (item.generation === host.generation) host.queue = host.queue.filter((m) => m.type !== "answer" || m.id !== item.job.id);`, ""],
  ["cancel-waiting-answer", `if (item.state === "running" || item.state === "finishing") effects.push({ type: "cancel-job"`, `if (item.state === "finishing") effects.push({ type: "cancel-job"`],
  ["cancel-waiting-answer", "if (told) answer(host, item, { ok: false, error: \"cancelled\" }, answerAt);", ""],
  ["timeout-drops-late-result", `error: "timed-out" } : clone(input.answer);`, `error: "refused" } : clone(input.answer);`],
  ["timeout-drops-late-result", `if (!item || (item.state !== "running" && item.state !== "finishing")) break;`, "if (!item) break;"],
  ["unknown-job-unsupported", "host.capabilities.includes(job.kind)", "true"],
  ["unknown-job-unsupported", "!JOB_KINDS.includes(job.kind) && ", "false && "],
  ["job-ids-are-never-reused", "findJob(host, id, host.generation) || jobs.some", "jobs.some"],
  ["job-ids-are-never-reused", " || jobs.some((j) => j.id === id)", ""],
  ["wake-replaced", "closing ? null : reply.wakeAt ?? null", "closing ? null : host.wakeAt ?? reply.wakeAt ?? null"],
  ["wake-replaced", `host.queue = host.queue.filter((item) => item.type !== "wake");`, ""],
  ["wake-cleared", "closing ? null : reply.wakeAt ?? null", "closing ? null : reply.wakeAt ?? host.wakeAt"],
  ["wake-cleared", `host.queue = host.queue.filter((item) => item.type !== "wake");`, ""],
  ["wake-after-sleep", `type: "wake" });\n      wakeForWork(host, effects);`, `type: "wake" });`],
  ["wake-after-sleep", "      host.wakeAt = null;\n      host.queue.push", "      host.queue.push"],
  ["closing-lets-saves-and-finish-run", "item.job.finish !== true && !isSave(item.job)) cancel", "!isSave(item.job)) cancel"],
  ["closing-lets-saves-and-finish-run", "item.job.finish !== true && !isSave(item.job)) cancel", "item.job.finish !== true) cancel"],
  ["closing-lets-saves-and-finish-run", `if (message.state !== "background") askForLock`, `if (message.state === "foreground") askForLock`],
  ["closing-cancels-the-rest", "closing && job.finish !== true && !isSave(job)", "false"],
  ["closing-cancels-the-rest", "item.job.finish !== true && !isSave(item.job)) cancel", "false) cancel"],
  ["closing-cancels-the-rest", "closing ? null : reply.wakeAt ?? null", "reply.wakeAt ?? null"],
  ["closing-sends-nothing-more", "    refuseWaitingEvents(host, effects);\n    host.queue = [];\n  }\n};", "    host.queue = [];\n  }\n};"],
  ["closing-sends-nothing-more", `  if (host.phase === "closing") {\n    if (running.length) return;`, `  if (host.phase === "closing" && !host.queue.length) {\n    if (running.length) return;`],
  ["closing-sends-nothing-more", `m?.type === "life" && m.state === "closing"`, "false"],
  ["version-update-required", `Object.hasOwn(raw, "v")) showFallback(host, "version", effects);`, `Object.hasOwn(raw, "v")) return;`],
  ["web-brain-restarts", `else if (host.platform === "phone") showFallback`, "else if (true) showFallback"],
  ["saves-outlive-a-stopped-brain", `item.state === "running" && isSave(item.job)) item.state = "finishing";`, "false) ;"],
  ["saves-outlive-a-stopped-brain", ` || running.some((item) => item.state === "finishing")) return;`, ") return;"],
  ["links-outlive-a-stopped-brain", `item.type === "queued-event" || item.type === "device" ||`, `item.type === "queued-event" ||`],
  ["phone-fault-fallback", `else if (host.platform === "phone") showFallback(host, "brain-stopped", effects);`, ""],
  ["bad-starts-in-a-row", `else if (host.unprovedStarts >= BAD_STARTS) showFallback(host, "bad-starts", effects);`, ""],
  ["bad-starts-in-a-row", "host.unprovedStarts = store.unprovedStarts;", ""],
  ["bad-starts-in-a-row", `effects.push({ type: "persist-starts", count: host.unprovedStarts });`, ""],
  ["bad-starts-in-a-row", `if (reason !== "brain-stopped") startedWell(host, effects);`, ""],
  ["bad-starts-in-a-row", `>= BigInt(GOOD_START_MS)) startedWell(host, effects);\n      if (host.wakeAt`, `< 0n) startedWell(host, effects);\n      if (host.wakeAt`],
  ["bad-starts-in-a-row", "    startedWell(host, effects);\n    letGo(host, effects);\n  }\n};", "    letGo(host, effects);\n  }\n};"],
  ["silent-brain-stops-at-ten-seconds", "host.activeMilliseconds >= BRAIN_REPLY_TIMEOUT_MS", "false"],
  ["silent-brain-stops-at-ten-seconds", "BRAIN_REPLY_TIMEOUT_MS = 10_000", "BRAIN_REPLY_TIMEOUT_MS = 9_000"],
  ["silent-brain-stops-at-ten-seconds", `else effects.push({ type: "report", reason: "not a reply" });`, "else { host.active = null; }"],
  ["only-running-time-counts", "host.activeMilliseconds += input.ran;", "host.activeMilliseconds = Number(since(now, host.active.now));"],
  ["only-running-time-counts", "    host.activeMilliseconds = 0;\n    effects", "    effects"],
  ["push-in-the-back-takes-the-lock", "else if (isCall(message)) wakeForWork(host, effects);", ""],
  ["push-in-the-back-takes-the-lock", "else if (isCall(message)) wakeForWork(host, effects);", "else wakeForWork(host, effects);"],
  ["opened-in-the-back", "host.inForeground = !input.inBack;", ""],
  ["opened-in-the-back", `if (!host.inForeground && !host.queue.some((item) => item.type === "life")) {`, "if (false) {"],
  ["lossless-timestamps", "since(now, host.wakeAt) < 0n", "Number(now) < Number(host.wakeAt)"],
  ["event-checked-in-turn", "else host.queue.push({ type: \"queued-event\", message: clone(input.message), drawn: clone(input.drawn) });", "else host.queue.push(clone(input.message));"],
  ["event-checked-against-what-was-drawn", "screenEventProblems(host.catalog, host.tree, event, drawn)", "screenEventProblems(host.catalog, host.tree, event, host.tree)"],
  ["event-held-while-waiting", "if (ended(host)) effects.push(refuse(input.message));", `if (ended(host) || host.lock !== "held") effects.push(refuse(input.message));`],
  ["event-handed-back-when-brain-stops", `if (host.active?.type === "event") effects.push(refuse(host.active));`, ""],
  ["event-handed-back-when-brain-stops", "    forgetBrain(host, effects);\n    refuseWaitingEvents(host, effects);\n  }\n};", "    forgetBrain(host, effects);\n  }\n};"],
  ["last-words-of-a-gone-field", "edit <= (host.lastWords[event.id] ?? -Infinity)", "Object.hasOwn(host.lastWords, event.id)"],
  ["last-words-of-a-gone-field", "edit <= (host.lastWords[event.id] ?? -Infinity)", "false"],
  ["last-words-of-a-gone-field", `if (typeof edit !== "number" ||`, `if (true || typeof edit !== "number" ||`],
  ["last-words-of-a-gone-field", `host.lastWords = Object.fromEntries(Object.entries(host.lastWords).filter(([id]) => !holds(host.tree!, id)));`, ""],
  ["bad-tree-not-drawn-rest-counts", "if (treeProblems.length) {", "if (false) {"],
  ["bad-tree-not-drawn-rest-counts", "    // The last good screen stays", "    host.wakeAt = null;\n    // The last good screen stays"],
  ["bad-tree-not-drawn-rest-counts", "    // The last good screen stays", "    reply.jobs = [];\n    // The last good screen stays"],
  ["bad-tree-not-drawn-rest-counts", "    // The last good screen stays", "    reply.cancel = [];\n    // The last good screen stays"],
  ["bad-part-of-a-reply-left-out", "if (check({ [key]: value })) sound[key] = value;", "sound[key] = value;"],
  ["bad-part-of-a-reply-left-out", `answer(host, item, { ok: false, error: "refused" }, now);`, ""],
  ["focus-and-say-need-their-screen", "host.tree !== null && holds(host.tree, reply.focus)", "true"],
  ["focus-and-say-need-their-screen", "    // The last good screen stays", "    if (reply.say) effects.push({ type: \"say\", words: reply.say });\n    // The last good screen stays"],
];

test("breaking any rule in the reference host fails a case that covers it", async () => {
  assert.deepEqual(REFERENCE_RULES.filter((rule) => !BROKEN.some(([broken]) => broken === rule)), [], "a rule nothing here breaks");
  const folder = mkdtempSync(join(tmpdir(), "app-host-"));
  try {
    const whole = source.replace(/from "\.\/([a-z-]+\.mts)"/g, (_, name: string) => `from ${JSON.stringify(new URL(`../src/${name}`, import.meta.url).href)}`);
    const missed: string[] = [];
    for (const [index, [rule, line, broken]] of BROKEN.entries()) {
      assert.equal(whole.split(line).length, 2, `${rule}: this must be in the source exactly once: ${line}`);
      const file = join(folder, `${index}.mts`);
      writeFileSync(file, whole.replace(line, () => broken));
      const { stepReferenceHost: step } = await import(pathToFileURL(file).href) as { stepReferenceHost: ReferenceTransition };
      const covering = cases.cases.filter((c) => c.covers.includes(rule));
      let noticed = false;
      try {
        noticed = checkReferenceCases({ ...cases, cases: covering }, step).some((problem) => covering.some((c) => problem.startsWith(`${c.id}[`)));
      } catch {
        noticed = true;
      }
      if (!noticed) missed.push(`${rule}: ${line} -> ${broken || "(gone)"}`);
    }
    assert.deepEqual(missed, []);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

const run = (...inputs: ReferenceInput[]) => inputs.reduce((step, input) => stepReferenceHost(step.host, input), { host: createReferenceHost(), effects: [] as ReturnType<typeof stepReferenceHost>["effects"] });
const start = (now: number) => createStart(now, Buffer.alloc(32, now).toString("base64"));
const open: ReferenceInput = { type: "open", platform: "phone", now: 1, lock: "acquired", store: { revision: 1, unprovedStarts: 0, inbox: [] }, start: start(1) };
const press: ReferenceInput = {
  type: "event", message: { v: 1, now: 9, type: "event", id: "add", event: "press" },
  drawn: { id: "add", component: "Screen.Button", props: { label: "Add" }, children: [] },
};

test("a press before any screen was drawn is refused", () => {
  assert.deepEqual(run(open, { type: "reply", now: 2, reply: { v: 1 } }, press).effects, [{ type: "refuse-event", id: "add", event: "press" }]);
});

test("nothing a brain sends makes the host throw", () => {
  for (const reply of [undefined, null, 7, "", [], {}, { v: 1n }, { v: 1, jobs: 3 }, { v: 1, jobs: [null, []] }, { v: 1, tree: null }, { v: 1, tree: { id: 1n } },
    { v: 1, cancel: [2], errandsDone: "all", focus: 4, say: {} }, { v: 1, unsupportedVersion: "x" }, Object.create({ v: 1 })]) {
    assert.doesNotThrow(() => run(open, { type: "reply", now: 2, reply }, { type: "reply", now: 3, reply }), JSON.stringify(reply, (_, v) => typeof v === "bigint" ? `${v}n` : v));
  }
});

test("an input the kit got wrong is reported and changes nothing", () => {
  const before = run(open, { type: "reply", now: 2, reply: { v: 1, jobs: [{ id: "a", kind: "random", input: { count: 8 } }] } }).host;
  const step = stepReferenceHost(before, { type: "job-result", id: "a", generation: 1, answer: { ok: true, value: "AA==" }, now: 3 });
  assert.deepEqual(step.effects.map((effect) => effect.type), ["report"]);
  assert.deepEqual(step.host, before);
});
