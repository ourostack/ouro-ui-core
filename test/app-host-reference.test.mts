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
import { parseAppHostCases, stringifyAppHostCase, type Json } from "../src/app-host.mts";

const cases = parseAppHostCases(
  readFileSync(new URL("../standard/hx/app-host.cases.json", import.meta.url), "utf8"),
) as unknown as ReferenceCases;
const source = readFileSync(new URL("../src/app-host-reference.mts", import.meta.url), "utf8");

test("the reference host passes every case", () => assert.deepEqual(checkReferenceCases(cases), []));

test("a changed expectation and a rule with no case are both found", () => {
  const changed = structuredClone(cases);
  changed.cases.find((c) => c.id === "messages-one-at-a-time")!.steps[0]!.expect.effects = [];
  assert.ok(checkReferenceCases(changed).some((problem) => problem.startsWith("messages-one-at-a-time[0].effects")));
  const uncovered = structuredClone(cases);
  for (const c of uncovered.cases) c.covers = c.covers.filter((rule) => rule !== "serialized-messages");
  assert.deepEqual(checkReferenceCases(uncovered), ["coverage: no case covers serialized-messages"]);
});

// Each one breaks a line of the reference host itself, the way a kit's host might get it wrong. A case that covers the
// rule has to notice. A rule can have several.
const BROKEN: [ReferenceRule, string, string][] = [
  ["takeover-deadline", "since(now, askedAt) >= BigInt(TAKEOVER_TIMEOUT_MS)", "false"],
  ["takeover-deadline", "since(now, askedAt) >= BigInt(TAKEOVER_TIMEOUT_MS)", "since(now, askedAt) > BigInt(TAKEOVER_TIMEOUT_MS)"],
  ["takeover-deadline", " || since(now, askedAt) < 0n;", ";"],
  ["takeover-deadline", "  host.takeoverAskedAt = null;\n", ""],
  ["takeover-deadline", " || host.takeoverAskedAt !== null) break;", ") break;"],
  ["takeover-deadline", " || host.takeoverAskedAt !== null) break;", " || host.takeoverAskedAt !== null || ended(host)) break;"],
  ["takeover-deadline", "        stopAndLetGo(host, now, effects);\n        break;\n", "        if (!host.inForeground) stopAndLetGo(host, now, effects);\n        break;\n"],
  ["takeover-deadline", "        stopAndLetGo(host, now, effects);\n        break;\n", "        stopAndLetGo(host, now, effects);\n"],
  ["takeover-deadline", "        stopAndLetGo(host, now, effects);\n        break;\n", "        letGo(host, effects);\n        break;\n"],
  ["takeover-deadline", "(item.holdsLock || ended(host))) || ", "isSave(item.job)) || "],
  ["takeover-deadline", "(item.holdsLock || ended(host))) || ", "true) || "],
  ["takeover-deadline", "  keepWaitingCalls(host, effects);\n  startedWell", "  startedWell"],
  ["takeover-deadline", "if (host.active !== null) host.activeMilliseconds += input.ran;", "if (host.active !== null && host.takeoverAskedAt === null) host.activeMilliseconds += input.ran;"],
  ["takeover-deadline", "        stopAndLetGo(host, now, effects);\n        break;\n", "        if (host.active !== null && host.activeMilliseconds >= BRAIN_REPLY_TIMEOUT_MS) brainStopped(host, now, effects);\n        else stopAndLetGo(host, now, effects);\n        break;\n"],
  ["take-over-when-asked", "    if (host.inForeground) askForLock(host, effects);\n", ""],
  ["take-over-when-asked", "    if (host.inForeground) askForLock(host, effects);\n", "    askForLock(host, effects);\n"],
  ["take-over-when-asked", "    if (host.inForeground) askForLock(host, effects);\n", "    if (host.inForeground) { askForLock(host, effects); effects.push({ type: \"ask-takeover\" }); }\n"],
  ["back-capability", "if (reply.canBack !== undefined) host.canBack = reply.canBack;", "host.canBack = reply.canBack ?? false;"],
  ["back-capability", "if (reply.canBack !== undefined) host.canBack = reply.canBack;", ""],
  ["back-capability", "if (treeProblems.length) {", "if (reply.canBack !== undefined) host.canBack = reply.canBack;\n  if (treeProblems.length) {"],
  ["back-capability", "host.canBack && !ended(host) && !host.inUsePage && !isClosing(host);", "host.canBack && !host.inUsePage && !isClosing(host);"],
  ["back-capability", "host.canBack && !ended(host) && !host.inUsePage && !isClosing(host);", "host.canBack && !ended(host) && !isClosing(host);"],
  ["back-capability", "host.canBack && !ended(host) && !host.inUsePage && !isClosing(host);", "host.canBack && !ended(host) && !host.inUsePage;"],
  ["back-capability", "  if (to !== host.backTold) effects.push(", "  if (false) effects.push("],
  ["back-capability", "  if (to !== host.backTold) effects.push(", "  effects.push("],
  ["back-capability", "else host.queue.push({ v: APP_HOST_VERSION, now, type: \"device\", change: \"back\" });", "else host.queue.unshift({ v: APP_HOST_VERSION, now, type: \"device\", change: \"back\" });"],
  ["back-capability", "  forgetBacks(host);\n  effects.push({ type: \"drop-brain\"", "  for (const m of host.queue) if (m.type === \"device\" && m.change === \"back\") effects.push({ type: \"platform-back\" });\n  forgetBacks(host);\n  effects.push({ type: \"drop-brain\""],
  ["back-capability", "  if (host.loadedRevision === null) return;\n  forgetBacks(host);\n", "  if (host.loadedRevision === null) return;\n"],
  ["back-capability", "effects: ReferenceEffect[]): void => {\n  forgetBacks(host);\n  host.inUsePage", "effects: ReferenceEffect[]): void => {\n  host.inUsePage"],
  ["back-capability", "effects: ReferenceEffect[]): void => {\n  forgetBacks(host);\n  host.takeoverAskedAt", "effects: ReferenceEffect[]): void => {\n  host.takeoverAskedAt"],
  ["back-capability", "  host.canBack = false;\n", ""],
  ["serialized-messages", `host.lock !== "held" || host.active !== null) return;`, `host.lock !== "held") return;`],
  ["queued-message-order", "const next = host.queue.shift()!;", "const next = host.queue.pop()!;"],
  ["store-lock-conflict", "        host.lockBusy = true;\n        showInUse(host, effects);\n", ""],
  ["store-lock-conflict", "host.inbox = clone(store.inbox);", "host.inbox = [...host.inbox, ...clone(store.inbox)].slice(-1);"],
  ["opening-link-once", `if (active.type === "start") host.openedWith = null;`, ""],
  ["wait-and-resume-unchanged", "host.loadedRevision !== null && host.loadedRevision !== store.revision", "host.loadedRevision !== null"],
  ["restart-after-store-change", "host.loadedRevision !== null && host.loadedRevision !== store.revision", "false"],
  ["old-work-never-reaches-a-new-brain", `(item) => item.type === "queued-event" || item.type === "queued-call" || item.type === "device" || item.type === "life"`, "() => true"],
  ["old-work-never-reaches-a-new-brain", `else if (item.state === "running") cancel(host, item, effects, null);`, ""],
  ["back-lets-go-after-its-saves", "holdsLock: isSave(job) || host.backWork,", "holdsLock: host.backWork,"],
  ["back-lets-go-after-its-saves", "holdsLock: isSave(job) || host.backWork,", "holdsLock: true,"],
  ["back-lets-go-after-its-saves", "(STORE_JOBS as readonly string[]).includes(job.kind);", `job.kind !== "setting-delete" && (STORE_JOBS as readonly string[]).includes(job.kind);`],
  ["back-lets-go-after-its-saves", "(STORE_JOBS as readonly string[]).includes(job.kind);", `job.kind !== "key-delete" && (STORE_JOBS as readonly string[]).includes(job.kind);`],
  ["back-lets-go-after-its-saves", "(STORE_JOBS as readonly string[]).includes(job.kind);", `job.kind === "file-list" || (STORE_JOBS as readonly string[]).includes(job.kind);`],
  ["unknown-job-unsupported", "!JOB_KINDS.includes(job.kind) && ", `!(JOB_KINDS.includes(job.kind) && job.kind !== "file-list") && `],
  ["unknown-job-unsupported", "!JOB_KINDS.includes(job.kind) && ", `!(JOB_KINDS.includes(job.kind) && job.kind !== "share") && `],
  ["unknown-job-unsupported", "!JOB_KINDS.includes(job.kind) && ", `!(JOB_KINDS.includes(job.kind) && job.kind !== "compose") && `],
  ["back-lets-go-after-its-saves", "holdsLock: isSave(job) || host.backWork,", "holdsLock: isSave(job) || opensPage(job) || host.backWork,"],
  ["one-system-page-in-front", "(!host.inForeground || host.inUsePage || ", "(host.inUsePage || "],
  ["closing-cancels-the-rest", "(item.job.finish !== true || opensPage(item.job))", "item.job.finish !== true"],
  ["one-system-page-in-front", "(!host.inForeground || host.inUsePage || ", "(!host.inForeground || "],
  ["one-system-page-in-front", `open.state === "running" && opensPage(open.job)`, "false"],
  ["one-system-page-in-front", `open.state === "running" && opensPage(open.job)`, `open.state === "running" && open.job.kind === job.kind`],
  ["one-system-page-in-front", `open.state === "running" && opensPage(open.job)`, `open.state === "running"`],
  ["one-system-page-in-front", `open.state === "running" && opensPage(open.job)`, "opensPage(open.job)"],
  ["unknown-job-unsupported", "!JOB_KINDS.includes(job.kind) && ", `!(JOB_KINDS.includes(job.kind) && job.kind !== "setting-delete") && `],
  ["unknown-job-unsupported", "!JOB_KINDS.includes(job.kind) && ", `!(JOB_KINDS.includes(job.kind) && job.kind !== "key-delete") && `],
  ["back-lets-go-after-its-saves", "holdsLock: isSave(job) || host.backWork,", `holdsLock: job.kind === "file-write" || host.backWork,`],
  ["back-lets-go-after-its-saves", `host.lock = "held";\n  host.lockBusy = false;\n  host.revision`, `host.lock = "held";\n  host.inForeground = true;\n  host.lockBusy = false;\n  host.revision`],
  ["back-work-holds-the-lock", "holdsLock: isSave(job) || host.backWork,", "holdsLock: isSave(job),"],
  ["back-work-holds-the-lock", "if (host.inForeground) host.backWork = false;", ""],
  ["back-work-holds-the-lock", `(next.type === "wake" || next.type === "errand" || next.type === "queued-call")) host.backWork = true;`, "false) ;"],
  ["back-lets-go-after-its-saves", "holdsLock: isSave(job) || host.backWork,", `holdsLock: isSave(job) || job.kind === "action" || host.backWork,`],
  ["time-up-lets-go", "(item.holdsLock || ended(host))) || ", "false) || "],
  ["time-up-lets-go", `isSave(job) && host.lock !== "held" ? "locked"`, `false ? "locked"`],
  ["time-up-lets-go", "  startedWell(host, effects);\n  letGo(host, effects);\n};", "};"],
  ["time-up-lets-go", `if (message.type === "life") host.inForeground = message.state === "foreground";`, `if (message.type === "life" && !ended(host)) host.inForeground = message.state === "foreground";`],
  ["time-up-lets-go", `host.inForeground || host.lock === "released") break;`, `host.inForeground || host.lock !== "held") break;`],
  ["errand-goes-after-its-saves", "saves: [...running], generation", "saves: [], generation"],
  ["errand-goes-after-its-saves", "saves: [...running], generation", "saves: running.slice(0, 1), generation"],
  ["errand-goes-after-its-saves", "saves: [...running], generation", "saves: running.filter((id) => reply.jobs.some((job) => job.id === id)), generation"],
  ["errand-goes-after-its-saves", "else if (!failed) {", "else {"],
  ["errand-goes-after-its-saves", "const failed = reply.jobLeftOut || ", "const failed = "],
  ["errand-goes-after-its-saves", "        jobLeftOut = true;\n        continue;", "        continue;"],
  ["errand-goes-after-its-saves", "      jobLeftOut = true;\n      if (id !== null) {", "      if (id !== null) {"],
  ["errand-goes-after-its-saves", "const errand = nextErrand(host);", `const errand = effects.some((e) => e.type === "refuse-event") ? undefined : nextErrand(host);`],
  ["errand-goes-after-its-saves", "  if (!landed) {\n    host.leaving = host.leaving.filter((l) => !waits(l));\n    return;\n  }\n", ""],
  ["errand-goes-after-its-saves", " || !host.given.includes(id)) effects", ") effects"],
  ["errand-given-again-to-a-new-brain", "  host.given = [];\n", ""],
  ["errands-wait-after-a-bad-start", "host.loadedRevision === null || host.unprovedStarts > 1", "host.loadedRevision === null"],
  ["errands-wait-after-a-bad-start", "        if (nextErrand(host)) continue;\n", ""],
  ["nothing-changes-without-the-lock", `effects: ReferenceEffect[]): void => {\n  if (host.lock !== "held") return;\n  for (`, "effects: ReferenceEffect[]): void => {\n  for ("],
  ["nothing-changes-without-the-lock", "  clearInbox(host, effects);\n  if (!ended", "  if (!ended"],
  ["nothing-changes-without-the-lock", `  if (host.lock !== "held") return;\n  host.startedAt = null;`, "  host.startedAt = null;"],
  ["job-answer-once", `if (!item || (item.state !== "running" && item.state !== "finishing")) break;`, "if (!item) break;"],
  ["cancel-waiting-answer", `if (item.generation === host.generation) host.queue = host.queue.filter((m) => m.type !== "answer" || m.id !== item.job.id);`, ""],
  ["cancel-waiting-answer", `if (item.state === "running" || item.state === "finishing") effects.push({ type: "cancel-job"`, `if (item.state === "finishing") effects.push({ type: "cancel-job"`],
  ["cancel-waiting-answer", "if (told) answer(host, item, { ok: false, error: \"cancelled\" }, answerAt);", ""],
  ["timeout-stops-the-job", `{ ok: false, error: "timed-out" };`, `{ ok: false, error: "refused" };`],
  ["timeout-stops-the-job", `if (!item || (item.state !== "running" && item.state !== "finishing")) break;`, "if (!item) break;"],
  ["timeout-stops-the-job", `if (input.type === "job-timeout") effects.push({ type: "cancel-job", id: input.id, generation: input.generation });`, `if (input.type === "job-timeout") {}`],
  ["timeout-stops-the-job", "        if (result.ok) {", "        if (true) {"],
  ["bad-result-refused", `result = wrong.length ? { ok: false, error: "refused" } : clone(input.answer);`, "result = clone(input.answer);"],
  ["bad-result-refused", `if (wrong.length) effects.push({ type: "report", reason: wrong.join("; ") });`, "if (wrong.length) return { host: previous, effects };"],
  ["unknown-job-unsupported", "host.capabilities.includes(job.kind)", "host.capabilities.some((kind) => job.kind.startsWith(kind))"],
  ["unknown-job-unsupported", "host.capabilities.includes(job.kind)", "true"],
  ["unknown-job-unsupported", "!JOB_KINDS.includes(job.kind) && ", "false && "],
  ["job-ids-are-never-reused", "findJob(host, id, host.generation) || jobs.some", "jobs.some"],
  ["job-ids-are-never-reused", " || jobs.some((j) => j.id === id)", ""],
  ["wake-replaced", "closing ? null : reply.wakeAt ?? null", "closing ? null : host.wakeAt ?? reply.wakeAt ?? null"],
  ["wake-replaced", `host.queue = host.queue.filter((item) => item.type !== "wake");`, ""],
  ["wake-cleared", "closing ? null : reply.wakeAt ?? null", "closing ? null : reply.wakeAt ?? host.wakeAt"],
  ["wake-cleared", `host.queue = host.queue.filter((item) => item.type !== "wake");`, ""],
  ["wake-after-sleep", `type: "wake" });\n      wakeForWork(host, effects);`, `type: "wake" });`],
  ["closing-lets-saves-and-finish-run", "(item.job.finish !== true || opensPage(item.job)) && !isSave(item.job)) cancel", "!isSave(item.job)) cancel"],
  ["closing-lets-saves-and-finish-run", "(item.job.finish !== true || opensPage(item.job)) && !isSave(item.job)) cancel", "(item.job.finish !== true || opensPage(item.job))) cancel"],
  ["closing-lets-saves-and-finish-run", `else if (message.state !== "background") askForLock`, `else if (message.state === "foreground") askForLock`],
  ["closing-cancels-the-rest", "closing && job.finish !== true && !isSave(job)", "false"],
  ["closing-cancels-the-rest", "(item.job.finish !== true || opensPage(item.job)) && !isSave(item.job)) cancel", "false) cancel"],
  ["closing-cancels-the-rest", "closing ? null : reply.wakeAt ?? null", "reply.wakeAt ?? null"],
  ["closing-sends-nothing-more", "    refuseWaitingEvents(host, effects);\n    keepWaitingCalls(host, effects);", "    keepWaitingCalls(host, effects);"],
  ["closing-sends-nothing-more", `if (message.state === "closing" && host.loadedRevision === null) leave(host, effects);\n      else if`, "if"],
  ["version-update-required", `Object.hasOwn(raw, "v")) showFallback(host, "version", effects);`, `Object.hasOwn(raw, "v")) return;`],
  ["saves-outlive-a-stopped-brain", `item.state === "running" && isSave(item.job)) item.state = "finishing";`, "false) ;"],
  ["saves-outlive-a-stopped-brain", ` || running.some((item) => item.state === "finishing")) return;`, ") return;"],
  ["links-outlive-a-stopped-brain", `item.type === "queued-event" || item.type === "queued-call" ||`, `item.type === "queued-event" ||`],
  ["phone-calls-survive-a-crash", `if (isCall(message) && host.platform === "phone") keepOnArrival(host, message, input.keepAs!, effects);`, ""],
  ["phone-calls-survive-a-crash", `keepOnArrival(host, { change: "link", value: input.start.link }, input.keepAs!, effects);`, `host.inbox.push(keep({ change: "link", value: input.start.link }, input.keepAs!).entry);`],
  ["phone-calls-survive-a-crash", "      count(entry, 1, effects);\n    }\n    if (next.type", "    }\n    if (next.type"],
  ["phone-calls-survive-a-crash", "  const kept = host.keptInFlight === null ? [] : [host.keptInFlight];", "  const kept: string[] = [];"],
  ["phone-calls-survive-a-crash", "host.inbox.some((entry) => entry.id === item.keepAs && mayGive(entry))", "true"],
  ["phone-calls-survive-a-crash", "host.inbox.some((entry) => entry.id === item.keepAs && mayGive(entry))", "host.inbox.some((entry) => entry.id === item.keepAs)"],
  ["phone-calls-survive-a-crash", "  if (!stopped) takeBackTries(host, effects);\n", ""],
  ["phone-calls-survive-a-crash", `  if (reason === "version") host.keptInFlight = null;\n`, ""],
  ["phone-calls-survive-a-crash", `  if (host.platform === "phone") {\n    host.activeCall = null;`, "  if (false) {\n    host.activeCall = null;"],
  ["phone-calls-survive-a-crash", `  if (host.platform === "web") {\n    if (host.openedWith`, "  if (true) {\n    if (host.openedWith"],
  ["phone-calls-survive-a-crash", `if (isCall(message) && host.platform === "web") effects.push(`, "if (isCall(message)) effects.push("],
  ["phone-calls-survive-a-crash", `if (host.platform === "web") effects.push(keep(message, input.keepAs!));\n        break;`, "effects.push(keep(message, input.keepAs!));\n        break;"],
  ["phone-calls-survive-a-crash", `host.activeCall !== null && host.platform === "web"`, "host.activeCall !== null"],
  ["links-kept-when-nobody-can-take-them", "  keepWaitingCalls(host, effects);\n  host.queue = [];\n  host.phase = \"fallback\";", "  host.queue = [];\n  host.phase = \"fallback\";"],
  ["links-kept-when-nobody-can-take-them", `if (isCall(message) && host.platform === "web") effects.push(keep(message, input.keepAs!));`, ""],
  ["links-kept-when-nobody-can-take-them", "  keepWaitingCalls(host, effects);\n  startedWell", "  startedWell"],
  ["old-work-never-reaches-a-new-brain", "input.generation !== host.generation || host.loadedRevision === null", "host.loadedRevision === null"],
  ["old-work-never-reaches-a-new-brain", "      if (input.generation !== host.generation) break;\n", ""],
  ["bad-starts-in-a-row", "host.unprovedStarts = store.unprovedStarts;", ""],
  ["bad-starts-in-a-row", `effects.push({ type: "persist-starts", count: host.unprovedStarts });`, ""],
  ["bad-starts-in-a-row", `if (reason !== "brain-stopped") clearStarts(host, effects);`, ""],
  ["bad-starts-in-a-row", "      if (lastedAMinute(host, now)) startedWell(host, effects);\n", ""],
  ["bad-starts-in-a-row", "        startedWell(host, effects);\n        // Errands", "        // Errands"],
  ["bad-starts-in-a-row", `host.loadedRevision !== null && host.active?.type !== "start") clearStarts`, "host.loadedRevision !== null) clearStarts"],
  ["bad-starts-in-a-row", `host.loadedRevision !== null && host.active?.type !== "start") clearStarts`, `host.active?.type !== "start") clearStarts`],
  ["silent-brain-stops-at-ten-seconds", "host.activeMilliseconds >= BRAIN_REPLY_TIMEOUT_MS", "false"],
  ["silent-brain-stops-at-ten-seconds", "BRAIN_REPLY_TIMEOUT_MS = 10_000", "BRAIN_REPLY_TIMEOUT_MS = 9_000"],
  ["silent-brain-stops-at-ten-seconds", `else effects.push({ type: "report", reason: "not a reply" });`, "else { host.active = null; }"],
  ["only-running-time-counts", "host.activeMilliseconds += input.ran;", "host.activeMilliseconds = Number(since(now, host.active.now));"],
  ["only-running-time-counts", "    host.activeMilliseconds = 0;\n    effects", "    effects"],
  ["push-in-the-back-takes-the-lock", "        wakeForWork(host, effects);\n        break;", "        break;"],
  ["push-in-the-back-takes-the-lock", `if (message.type !== "life") break;`, `if (message.type !== "life") { wakeForWork(host, effects); break; }`],
  ["opened-in-the-back", "host.inForeground = !input.inBack;", ""],
  ["opened-in-the-back", `if (!host.inForeground && !host.queue.some((item) => item.type === "life")) {`, "if (false) {"],
  ["lossless-timestamps", "since(now, host.wakeAt) < 0n", "Number(now) < Number(host.wakeAt)"],
  ["push-in-the-back-takes-the-lock", "else host.queue.push({ type: \"queued-event\", message: clone(input.message), drawn: clone(input.drawn) });", "else { host.queue.push({ type: \"queued-event\", message: clone(input.message), drawn: clone(input.drawn) }); wakeForWork(host, effects); }"],
  ["event-checked-in-turn", "if (!eventCounts(host, next)) {", "if (false) {"],
  ["event-checked-against-what-was-drawn", "here ? host.tree : drawn, event, drawn)", "here ? host.tree : drawn, event, here ? host.tree : drawn)"],
  ["event-held-while-waiting", "if (ended(host)) effects.push(refuse(input.message));", `if (ended(host) || host.lock !== "held") effects.push(refuse(input.message));`],
  ["event-handed-back-when-brain-stops", `if (host.active?.type === "event") effects.push(refuse(host.active));`, ""],
  ["last-words-of-a-gone-field", "words === null || words === host.lastWords[event.id]", "true"],
  ["last-words-of-a-gone-field", "words === null || words === host.lastWords[event.id]", "words === null"],
  ["last-words-of-a-gone-field", "words === null || words === host.lastWords[event.id]", "false"],
  ["last-words-of-a-gone-field", "if (words !== null) host.lastWords", "if (words !== null && !here) host.lastWords"],
  ["last-words-of-a-gone-field", "!holds(reply.tree!, id) || (before !== null && holds(before, id))", "true"],
  ["bad-tree-not-drawn-rest-counts", "if (treeProblems.length) {", "if (false) {"],
  ["bad-tree-not-drawn-rest-counts", "    // The last good screen stays", "    host.wakeAt = null;\n    // The last good screen stays"],
  ["bad-tree-not-drawn-rest-counts", "    // The last good screen stays", "    reply.jobs = [];\n    // The last good screen stays"],
  ["bad-tree-not-drawn-rest-counts", "    // The last good screen stays", "    reply.cancel = [];\n    // The last good screen stays"],
  ["bad-part-of-a-reply-left-out", `if (check({ [key]: value })) sound[key] = value;\n      else if (key === "jobs") jobLeftOut = true;`, "sound[key] = value;"],
  ["bad-part-of-a-reply-left-out", `answer(host, item, { ok: false, error: "refused" }, now);`, ""],
  ["focus-and-say-need-their-screen", "host.tree !== null && holds(host.tree, reply.focus)", "true"],
  ["focus-and-say-need-their-screen", "    // The last good screen stays", "    if (reply.say) effects.push({ type: \"say\", words: reply.say });\n    // The last good screen stays"],
  ["opening-link-once", "now, link: host.openedWith?.link ?? null }", "now }"],
  ["back-lets-go-after-its-saves", "(host.inForeground || host.backWork || host.queue.length > 0 || host.inbox.some(mayGive))", "true"],
  ["errands-wait-after-a-bad-start", "host.inbox.some(mayGive)", "host.inbox.length > 0"],
  ["errands-wait-after-a-bad-start", "!host.given.includes(entry.id) && mayGive(entry)", "!host.given.includes(entry.id)"],
  ["errands-wait-after-a-bad-start", "    host.backWork = false;\n  } else", "  } else"],
  ["closing-sends-nothing-more", "    forgetBrain(host, effects);\n    if (closing) leave(host, effects);", "    forgetBrain(host, effects);"],
  ["closing-sends-nothing-more", "  if (closing) leave(host, effects);\n  else showFallback", "  showFallback"],
  ["web-brain-restarts", `BAD_STARTS && host.platform === "web"`, "BAD_STARTS && false"],
  ["phone-fault-fallback", `BAD_STARTS && host.platform === "web"`, "BAD_STARTS"],
  ["bad-starts-in-a-row", `host.unprovedStarts < BAD_STARTS && host.platform`, "host.platform"],
  ["bad-starts-in-a-row", `host.unprovedStarts >= BAD_STARTS ? "bad-starts" : "brain-stopped"`, `"brain-stopped"`],
  ["bad-starts-in-a-row", "  if (lastedAMinute(host, now)) startedWell(host, effects);\n  const closing", "  const closing"],
  ["links-kept-when-nobody-can-take-them", " else if (host.activeCall !== null) host.queue.unshift(host.activeCall);", ""],
  ["links-kept-when-nobody-can-take-them", "  keepCallInFlight(host, effects);\n", ""],
  ["links-kept-when-nobody-can-take-them", "for (const id of [...kept, ...(reply.errandsDone ?? [])])", "for (const id of reply.errandsDone ?? [])"],
  ["links-kept-when-nobody-can-take-them", "  if (host.openedWith !== null) effects.push(", "  if (false) effects.push("],
  ["links-kept-when-nobody-can-take-them", `      if (message.state === "closing" && host.lock !== "held") keepWaitingCalls(host, effects);\n`, ""],
  ["time-up-lets-go", `        // It came as the host was taking its request back.\n        effects.push({ type: "lock", action: "release" });`, ""],
  ["time-up-lets-go", "  if (isClosing(host)) leave(host, effects);\n", ""],
  ["opened-in-the-back", "      host.inForeground = !input.inBack;\n", "      host.inForeground = !(input.lock === \"acquired\" && input.inBack);\n"],
  ["event-handed-back-when-brain-stops", `host.platform === "web") {\n    refuseWaitingEvents(host, effects);`, `host.platform === "web") {`],
  ["errands-wait-after-a-bad-start", "(entry.tries ?? 0) < 2;", "(entry.tries ?? 0) < 1;"],
  ["bad-starts-in-a-row", `  if (host.platform === "phone") host.unprovedStarts = store.unprovedStarts;`, "  host.unprovedStarts = store.unprovedStarts;"],
  ["bad-starts-in-a-row", `if (host.platform === "phone") effects.push({ type: "persist-starts", count: host.unprovedStarts });`, `effects.push({ type: "persist-starts", count: host.unprovedStarts });`],
  ["links-kept-when-nobody-can-take-them", "      host.inbox.push(clone(effect.entry));\n", ""],
  ["links-kept-when-nobody-can-take-them", "host.leaving = host.leaving.filter((l) => !l.answered);", ""],
  ["links-kept-when-nobody-can-take-them", `if (isCall(message) && isClosing(host) && host.lock !== "held") {`, "if (false) {"],
  ["errand-goes-after-its-saves", "      host.leaving = host.leaving.filter((l) => l.entry !== id);\n", ""],
  ["back-work-holds-the-lock", "    if (!host.inForeground) host.backWork = true;\n    // A start", "    // A start"],
  ["take-over-when-asked", `      effects.push({ type: "ask-takeover" });\n`, ""],
  ["take-over-when-asked", `      if (host.lock === "waiting") effects.push(`, `      if (false) effects.push(`],
  ["take-over-when-asked", `host.inForeground && host.takeover !== "asked"`, "host.inForeground"],
  ["take-over-when-asked", "  if (host.takeover !== null && !ended(host)) {", "  if (false) {"],
  ["take-over-when-asked", "  if (host.takeover !== null && !ended(host)) {", `  if (host.takeover === "asked" && !ended(host)) {`],
  ["take-over-when-asked", `    if (host.tree !== null) effects.push({ type: "draw", tree: clone(host.tree) });\n`, ""],
  ["take-over-when-asked", `      host.takeover = "asked";\n      host.inForeground = false;\n      host.queue.push(`, `      host.takeover = "asked";\n      host.inForeground = false;\n      [].push(`],
  ["take-over-when-asked", "      if (host.inForeground && !host.inUsePage) showInUse(host, effects);\n", ""],
  ["take-over-when-asked", "      if (host.inForeground && !host.inUsePage)", "      if (!host.inUsePage)"],
  ["take-over-when-asked", "      if (host.inForeground && host.lockBusy && !host.inUsePage) showInUse(host, effects);\n", ""],
  ["errands-wait-after-a-bad-start", "          count(errand, 1, effects);\n", ""],
  ["errands-wait-after-a-bad-start", " && !host.counted.includes(entry.id)) count(entry, 1, effects);", ") count(entry, 1, effects);"],
  ["errands-wait-after-a-bad-start", "count(entry, -1, effects);", "{}"],
  ["errands-wait-after-a-bad-start", `host.active?.type === "errand" && host.active.id === id || `, ""],
  ["phone-calls-survive-a-crash", " || host.keptInFlight === id;", ";"],
  ["links-kept-when-nobody-can-take-them", "host.activeCall.keepAs, 1)", "host.activeCall.keepAs)"],
  ["links-kept-when-nobody-can-take-them", `host.openedWith.tries++;`, "{}"],
  ["errands-wait-after-a-bad-start", `host.counted = host.counted.filter((id) => busyWith(host, id));`, "host.counted = [];"],
  ["take-over-when-asked", `if (!host.inUsePage) effects.push({ type: "draw", tree: clone(reply.tree) });`, `effects.push({ type: "draw", tree: clone(reply.tree) });`],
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
      // By what the host does: `state` is the reference's own, so a kit may skip it, and a crash isn't a case noticing.
      const covering = cases.cases.filter((c) => c.covers.includes(rule)).map((c) => ({ ...c, steps: c.steps.map(({ input, expect: { effects } }) => ({ input, expect: { effects } })) }));
      const noticed = covering.some((c) => {
        try {
          return checkReferenceCases({ ...cases, cases: [c] }, step).some((problem) => problem.startsWith(`${c.id}[`));
        } catch {
          return false;
        }
      });
      if (!noticed) missed.push(`${rule}: ${line} -> ${broken || "(gone)"}`);
    }
    assert.deepEqual(missed, []);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

const run = (...inputs: ReferenceInput[]) => inputs.reduce((step, input) => stepReferenceHost(step.host, input), { host: createReferenceHost(), effects: [] as ReturnType<typeof stepReferenceHost>["effects"] });
const start = (now: number) => createStart(now, new Uint8Array(32).fill(now));
const open: ReferenceInput = { type: "open", platform: "phone", now: 1, lock: "acquired", store: { revision: 1, unprovedStarts: 0, inbox: [] }, start: start(1) };
const press: ReferenceInput = {
  type: "event", message: { v: 3, now: 9, type: "event", id: "add", event: "press" },
  drawn: { id: "add", component: "Screen.Button", props: { label: "Add" }, children: [] },
};

const reply = (now: number, more = {}): ReferenceInput => ({ type: "reply", generation: 1, now, reply: { v: 3, ...more } });

test("a phone keeps a push before giving it to the brain", () => {
  const push: ReferenceInput = { type: "message", message: { v: 3, now: 3, type: "device", change: "push", value: "news" }, keepAs: "news" };
  const step = run(open, reply(2), push);
  assert.deepEqual(step.effects.map((effect) => effect.type), ["inbox", "inbox", "send"]);
  assert.deepEqual(step.host.inbox, [{ id: "news", value: { push: "news" }, tries: 1 }]);
});

test("a crash leaves the push for an errand, and two crashes stop its retries", () => {
  const push: ReferenceInput = { type: "message", message: { v: 3, now: 3, type: "device", change: "push", value: "news" }, keepAs: "news" };
  const first = run(open, reply(2), push).host;
  const restart: ReferenceInput = { type: "open", platform: "phone", now: 4, lock: "acquired", store: { revision: 1, unprovedStarts: 1, inbox: first.inbox }, start: start(4) };
  const waiting = run(restart, reply(5));
  assert.equal(waiting.host.active, null);
  const retry = stepReferenceHost(waiting.host, { type: "clock", now: 60_004, ran: 0, start: start(6) });
  assert.deepEqual(retry.effects.map((effect) => effect.type), ["persist-starts", "inbox", "send"]);
  assert.deepEqual(retry.host.inbox, [{ id: "news", value: { push: "news" }, tries: 2 }]);
  assert.equal(retry.host.active?.type, "errand");
  const again: ReferenceInput = { type: "open", platform: "phone", now: 60_005, lock: "acquired", store: { revision: 1, unprovedStarts: 0, inbox: retry.host.inbox }, start: start(7) };
  assert.equal(run(again, reply(60_006)).host.active, null);
});

test("a queued phone link is kept once, and an answered push is removed", () => {
  const link: ReferenceInput = { type: "message", message: { v: 3, now: 3, type: "device", change: "link", value: "app:news" }, keepAs: "link" };
  const waiting = run(open, link);
  assert.deepEqual(waiting.effects.map((effect) => effect.type), ["inbox"]);
  const fallback = stepReferenceHost(waiting.host, { type: "brain-fault", generation: 1, now: 4, start: start(4) });
  assert.equal(fallback.effects.filter((effect) => effect.type === "inbox" && effect.action === "append").length, 0);
  const push: ReferenceInput = { type: "message", message: { v: 3, now: 3, type: "device", change: "push", value: "news" }, keepAs: "news" };
  const answered = run(open, reply(2), push, reply(4));
  assert.equal(answered.effects.filter((effect) => effect.type === "inbox" && effect.action === "delete").length, 1);
  assert.deepEqual(answered.host.inbox, []);
});

test("a browser still sends a push without writing it first", () => {
  const browser = { ...open, platform: "web" } as ReferenceInput;
  const push: ReferenceInput = { type: "message", message: { v: 3, now: 3, type: "device", change: "push", value: "news" }, keepAs: "news" };
  assert.deepEqual(run(browser, reply(2), push).effects.map((effect) => effect.type), ["send"]);
});

test("a press before any screen was drawn is refused", () => {
  assert.deepEqual(run(open, reply(2), press).effects, [{ type: "refuse-event", id: "add", event: "press" }]);
});

test("nothing a brain sends makes the host throw", () => {
  for (const sent of [undefined, null, 7, "", [], {}, { v: 2n }, { v: 3, jobs: 3 }, { v: 3, jobs: [null, []] }, { v: 3, tree: null }, { v: 3, tree: { id: 1n } },
    { v: 3, cancel: [2], errandsDone: "all", focus: 4, say: {} }, { v: 3, unsupportedVersion: "x" }, Object.create({ v: 3 })]) {
    assert.doesNotThrow(() => run(open, { type: "reply", generation: 1, now: 2, reply: sent }, { type: "reply", generation: 1, now: 3, reply: sent }), JSON.stringify(sent, (_, v) => typeof v === "bigint" ? `${v}n` : v));
  }
});

test("an input the kit got wrong is reported and changes nothing", () => {
  const before = run(open, reply(2)).host;
  const step = stepReferenceHost(before, { type: "message", message: { v: 3, now: 3, type: "device", change: "push", value: {} } });
  assert.deepEqual(step.effects.map((effect) => effect.type), ["report"]);
  assert.deepEqual(step.host, before);
});

const isReply = (sent: unknown): boolean => typeof sent === "object" && sent !== null && (sent as { v?: unknown }).v === 3;

// Hand-written cases find the mistakes somebody thought of. These take thousands of orders nobody did.
test("no order of events breaks what must always hold", () => {
  const button = (id: string) => ({ id, component: "Screen.Button", props: { label: id }, children: [] });
  const screens = [[button("a"), button("b")], [button("a")]].map((children) => ({ id: "root", component: "Stack", props: {}, children }));
  for (let seed = 1; seed <= Number(process.env.SEEDS ?? 300); seed++) {
    let state = seed;
    const pick = (n: number): number => {
      state = Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0;
      return ((state ^ (state >>> 13)) >>> 0) % n;
    };
    const platform = pick(2) ? "web" : "phone";
    const store = { revision: 1, unprovedStarts: pick(2), inbox: [] as { id: string; value: Json; tries?: number }[] };
    let now = 1, next = 0, held = false, front = true, host = createReferenceHost();
    const said = new Set<string>(), taken = new Set<string>(), stops = new Map<string, number>(), answered = new Set<string>(), jobs: { id: string; generation: number; save: boolean }[] = [];
    let sent: { call?: string } = {}, had: string[] = [];
    // Backs the host still has, and who it last said has back.
    let backs: { now: number; generation: number }[] = [], told = "platform";
    const landed = new Set<string>(), savesOf = new Map<string, string[]>(), history: string[] = [];
    const take = (input: ReferenceInput): void => {
      history.push(stringifyAppHostCase(input));
      const why = (what: string): string => `seed ${seed}: ${what}\n${history.join("\n")}`;
      const before = host;
      if (input.type === "open") front = !input.inBack;
      if (input.type === "reply" && isReply(input.reply) && host.active !== null && sent.call) taken.add(sent.call);
      if (input.type === "takeover-asked" && held && host.phase === "running" && host.takeoverAskedAt === null) front = false;
      if (input.type === "carry-on" && !held && (host.phase === "waiting" || host.phase === "background")) front = true;
      if (input.type === "back") backs.push({ now, generation: host.generation });
      if (input.type === "message" && input.message.type === "life") front = input.message.state === "foreground";
      const step = stepReferenceHost(host, input);
      host = step.host;
      let left = 0, letGo = false;
      for (const effect of step.effects) {
        if (effect.type === "back-goes-to") {
          assert.notEqual(effect.to, told, why("said again who has back"));
          told = effect.to;
        }
        if (effect.type === "platform-back") left++;
        if (effect.type === "drop-brain" || effect.type === "fallback" || (effect.type === "lock" && effect.action === "release")) letGo = true;
        if (effect.type === "send" && effect.message.type === "device" && effect.message.change === "back") {
          const at = backs.findIndex((back) => back.now === Number(effect.message.now) && back.generation === effect.generation);
          assert.ok(at >= 0, why("a back came twice, or to a brain it wasn't pressed on"));
          backs.splice(at, 1);
        }
        if (effect.type === "lock") held = effect.action === "acquire" && input.type === "open";
        if (effect.type === "persist-starts") { assert.ok(held, why("counted a start without the lock")); store.unprovedStarts = effect.count; }
        if (effect.type === "inbox" && effect.action === "append") store.inbox.push(effect.entry);
        if (effect.type === "inbox" && effect.action === "count") {
          assert.ok(held, why("counted a try without the lock"));
          store.inbox = store.inbox.map((e) => e.id === effect.entry.id ? effect.entry : e);
        }
        if (effect.type === "lock" && effect.action === "release") had = had.filter((id) => host.active?.type === "errand" && host.active.id === id || host.keptInFlight === id);
        if (effect.type === "inbox" && effect.action === "delete") {
          assert.ok(held, why("cleared the inbox without the lock"));
          assert.ok(said.has(effect.entry.id) || taken.has(effect.entry.id), why("an errand went that no brain was done with"));
          assert.ok((savesOf.get(effect.entry.id) ?? []).every((id) => landed.has(id)), why("an errand went before its saves"));
          taken.add(effect.entry.id);
          store.inbox = store.inbox.filter((e) => e.id !== effect.entry.id);
        }
        if (effect.type === "start-job") {
          const save = effect.job.kind === "file-write";
          assert.ok(held || !save, why("a save began without the lock"));
          jobs.push({ id: effect.job.id, generation: effect.generation, save });
        }
        if (effect.type === "cancel-job") jobs.splice(jobs.findIndex((j) => j.id === effect.id && j.generation === effect.generation), 1);
        if (effect.type === "drop-brain") {
          if (input.type === "brain-fault" || input.type === "clock") for (const id of had) stops.set(id, (stops.get(id) ?? 0) + 1);
          sent = {};
          had = [];
        }
        if (effect.type === "send") {
          const { message } = effect;
          sent = message.type === "start" && message.link !== null ? { call: "opened" }
            : message.type === "device" && message.change === "push" ? { call: String(message.value) } : {};
          // A phone's link or push is an entry from the start, so its tries count like an errand's.
          const entry = message.type === "errand" ? message.id : platform === "phone" ? sent.call : undefined;
          if (entry !== undefined) {
            assert.ok((stops.get(entry) ?? 0) < 2, why("an entry that stopped two brains came again"));
            had.push(entry);
          }
          assert.ok(held, why("spoke to the brain without the lock"));
          assert.equal(effect.generation, host.generation, why("spoke to an old brain"));
          if (effect.message.type === "answer") {
            const id = `${effect.generation}/${effect.message.id}`;
            assert.ok(!answered.has(id), why("answered twice"));
            answered.add(id);
          }
        }
      }
      assert.ok(step.effects.filter((e) => e.type === "send").length <= (before.active === null || input.type !== "event" ? 1 : 0), why("two messages at once"));
      const gone = host.phase === "stopped" || host.phase === "fallback";
      const mine = input.type === "back" && told === "platform";
      assert.equal(left, mine ? 1 : 0, why("the platform got a back that isn't its own, or missed one that is"));
      if (mine) backs.pop();
      const waiting = host.queue.flatMap((m) => m.type === "device" && m.change === "back" ? [Number(m.now)] : []);
      if (letGo) backs = backs.filter((back) => waiting.includes(back.now));
      assert.deepEqual(backs.map((back) => back.now), waiting, why("a back was lost while its screen was there"));
      if (gone || host.inUsePage || step.effects.some((effect) => effect.type === "drop-brain")) assert.ok(told === "platform" && backs.length === 0, why("back is stuck with a brain that can't take it"));
      if (input.type === "time-up") assert.ok(!held && host.lock === "released", why("slept with the lock"));
      if (input.type === "clock" && before.takeoverAskedAt !== null && Number(input.now) - Number(before.takeoverAskedAt) >= 2_000) assert.ok(!held, why("kept the other tab waiting"));
      if (!held) assert.equal(host.takeoverAskedAt, null, why("a limit outlived the lock"));
      // A phone can be ended at any step, so only the inbox can be counted on.
      if (platform === "phone") for (const id of calls) assert.ok(taken.has(id) || store.inbox.some((e) => e.id === id), why(`${id} was not written down`));
      // Once the app is asleep or done for, only the inbox can bring these back.
      if (gone || (input.type === "time-up" && !front)) for (const id of calls) assert.ok(taken.has(id) || store.inbox.some((e) => e.id === id), why(`${id} was lost`));
      if (gone && jobs.length === 0) assert.ok(!held, why("kept the lock with nothing left to do"));
      if (held && !gone && host.phase !== "closing" && host.active === null) {
        const busy = jobs.some((job) => job.save);
        assert.ok(busy || host.loadedRevision !== null, why("held the lock with no brain and nothing to wait for"));
        if (host.loadedRevision !== null) assert.equal(host.queue.length, 0, why("something waits and nothing is with the brain"));
        if (host.loadedRevision !== null && host.unprovedStarts < 2) assert.ok(host.inbox.every((e) => host.given.includes(e.id) || (e.tries ?? 0) >= 2), why("an errand waits for nothing"));
        if (!front) assert.ok(jobs.length > 0, why("an app in the back holds the lock for nothing"));
      }
    };
    const begin = (): ReturnType<typeof start> => createStart(now, new Uint8Array(32).fill(now % 251));
    const calls: string[] = [], where = pick(4) ? {} : { inBack: true };
    // The system ends a phone's app without a word, now and then, and what only it knew is gone.
    const relaunch = (): void => {
      for (const id of had) stops.set(id, (stops.get(id) ?? 0) + 1);
      host = createReferenceHost();
      [held, sent, had, backs, told] = [true, {}, [], [], "platform"];
      jobs.length = 0;
      take({ type: "open", platform, now, lock: "acquired", store: structuredClone(store), start: begin() });
    };
    if (pick(4)) {
      held = true;
      const link = pick(3) ? null : "app:opened";
      if (link) calls.push("opened");
      take({ type: "open", platform, now, lock: "acquired", store: structuredClone(store), start: { ...begin(), link }, ...(link ? { keepAs: "opened" } : {}), ...where });
    } else take({ type: "open", platform, now, lock: "busy", start: begin(), ...(pick(2) ? { errand: { id: "opened-for", value: {} } } : {}), ...where });
    for (let i = 0; i < 24; i++) {
      now += pick(12) ? 1 : 61_000;
      const job = jobs.length ? jobs[pick(jobs.length)]! : null;
      switch (pick(15)) {
        case 14: take({ type: "back", now }); break;
        case 13: if (platform === "phone" && (host.phase === "fallback" || !pick(3))) relaunch(); else if (host.lock === "waiting") take({ type: "lock-busy", now }); break;
        case 12: take({ type: pick(2) ? "takeover-asked" : "carry-on", now }); break;
        case 0: take({ type: "message", message: { v: 3, now, type: "life", state: pick(9) ? "background" : "closing" } }); break;
        case 1: take({ type: "message", message: { v: 3, now, type: "life", state: "foreground" } }); break;
        case 2: { const id = `push-${next++}`; calls.push(id); take({ type: "message", message: { v: 3, now, type: "device", change: "push", value: id }, keepAs: id }); break; }
        case 3: { const entry = { id: `errand-${next++}`, value: {} }; store.inbox.push(entry); take({ type: "inbox-arrived", entry, now }); break; }
        case 4: take({ type: "event", message: { v: 3, now, type: "event", id: pick(2) ? "a" : "b", event: "press" }, drawn: screens[0]! }); break;
        case 5: if (!pick(3)) take({ type: "brain-fault", generation: Math.max(1, host.generation - (pick(4) ? 0 : 1)), now, start: begin() }); break;
        case 6: if (!front) take({ type: "time-up", now }); break;
        case 7: take({ type: "clock", now, ran: pick(6) ? 1 : 10_000, start: begin() }); break;
        case 8: if (host.lock === "waiting" || (host.lock === "released" && !pick(4))) {
          if (!pick(3)) store.revision++;
          held = true;
          take({ type: "lock-acquired", now, store: structuredClone(store), start: begin() });
        } break;
        case 9: if (job) {
          const how = pick(4);
          if (how === 0) { take({ type: "job-timeout", id: job.id, generation: job.generation, now }); break; }
          jobs.splice(jobs.indexOf(job), 1);
          if (how > 1 && job.save) { store.revision++; landed.add(`${job.generation}/${job.id}`); }
          take({ type: "job-result", id: job.id, generation: job.generation, now, answer: how === 1 ? { ok: false, error: "refused" } : { ok: true, value: job.save ? null : { status: 200, headers: {}, body: new Uint8Array() } } });
        } break;
        default: if (host.active !== null) {
          if (!pick(12)) { take({ type: "reply", generation: host.generation, now, reply: [7, { v: 3, jobs: 3 }, { v: 1 }][pick(3)] }); break; }
          const ids = Array.from({ length: pick(3) }, () => `job-${next++}`);
          const asked = ids.map((id) => pick(2)
            ? { id, kind: "file-write", input: { path: "/log", bytes: pick(6) ? new Uint8Array(2) : "no" } }
            : { id, kind: "request", input: { url: "https://example.com", method: "GET", headers: {}, retryable: false }, ...(pick(3) ? {} : { finish: true }) });
          const done = host.given.filter(() => pick(2));
          for (const id of [...done, ...(sent.call ? [sent.call] : [])]) {
            if (id !== sent.call) said.add(id);
            savesOf.set(id, [...jobs.filter((j) => j.save && j.generation === host.generation).map((j) => j.id), ...asked.filter((j) => j.kind === "file-write").map((j) => j.id)].map((j) => `${host.generation}/${j}`));
          }
          take({ type: "reply", generation: host.generation, now, reply: { v: 3, ...(pick(3) ? {} : { tree: screens[pick(2)] }), ...(pick(2) ? {} : { canBack: pick(3) > 0 }), jobs: asked, errandsDone: done, ...(job && !pick(4) ? { cancel: [job.id] } : {}), ...(pick(4) ? {} : { wakeAt: now + pick(40) }) } });
        }
      }
    }
    for (const id of calls) assert.ok(taken.has(id) || sent.call === id || store.inbox.some((e) => e.id === id) || host.queue.some((m) => m.type === "queued-call" && m.keepAs === id), `seed ${seed}: ${id} was lost\n${history.join("\n")}`);
  }
});
