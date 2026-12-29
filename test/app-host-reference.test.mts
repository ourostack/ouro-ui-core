import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  checkReferenceCases,
  createReferenceHost,
  createStart,
  REFERENCE_RULES,
  replayReferenceCases,
  stepReferenceHost,
  type ReferenceInput,
  type ReferenceRule,
  type ReferenceStep,
  type ReferenceCases,
} from "../src/app-host-reference.mts";
import { parseAppHostJson } from "../src/app-host.mts";

const cases = parseAppHostJson(
  readFileSync(new URL("../standard/hx/app-host/cases.json", import.meta.url), "utf8"),
) as ReferenceCases;

test("reference app-host cases replay without drift", () => {
  assert.deepEqual(checkReferenceCases(cases), []);
  assert.equal(
    replayReferenceCases(cases).length,
    cases.cases.reduce((total, c) => total + c.steps.length, 0),
  );
});

test("reference case checking detects changed expectations and missing coverage", () => {
  const changed = structuredClone(cases);
  changed.cases[0]!.steps[0]!.expect.effects = [];
  assert.ok(checkReferenceCases(changed).some((problem) => problem.includes("serialized-message-order[0].effects")));

  const uncovered = structuredClone(cases);
  for (const c of uncovered.cases) c.covers = c.covers.filter((rule) => rule !== "serialized-messages");
  assert.ok(checkReferenceCases(uncovered).some((problem) => problem === "coverage: no case covers serialized-messages"));
});

test("every reference rule has a case killed by a rule-specific regression", () => {
  for (const rule of REFERENCE_RULES) {
    const c = cases.cases.find((entry) => entry.covers.includes(rule));
    assert.ok(c, `no case covers ${rule}`);
    const transition = (host: Parameters<typeof stepReferenceHost>[0], input: ReferenceInput): ReferenceStep => {
      let previous = structuredClone(host);
      let testInput = structuredClone(input);
      if (rule === "queued-message-order" && testInput.type === "reply" && previous.queue.length > 1) {
        previous.queue.reverse();
      }
      if (rule === "persistent-failure-count" && testInput.type === "open" && testInput.failureHistory?.length) {
        testInput.failureHistory = [];
      }
      if (rule === "persistent-failure-count" && testInput.type === "open") previous.failures = [];
      if (rule === "foreground-only-watchdog" && testInput.type === "clock" && previous.active !== null && testInput.start) {
        testInput.start = undefined;
      }
      if (rule === "wake-after-sleep" && testInput.type === "clock" && previous.phase === "background") {
        previous.wakeAt = null;
      }
      if (rule === "lossless-timestamps" && testInput.type === "clock" && typeof testInput.now === "bigint") {
        testInput.now--;
      }

      if (rule === "event-checked-against-what-was-drawn" && testInput.type === "reply" && !("unsupportedVersion" in testInput.reply)) {
        for (const item of previous.queue) if (item.type === "queued-event" && testInput.reply.tree) item.drawn = testInput.reply.tree;
      }
      if (rule === "last-words-of-a-gone-field-once") previous.lastWords = [];

      const result = structuredClone(stepReferenceHost(previous, testInput));
      const send = result.effects.find((effect) => effect.type === "send");
      switch (rule) {
        case "serialized-messages":
          if (send?.type === "send") send.message.v++;
          break;
        case "store-lock-conflict":
          if (testInput.type === "open" && testInput.lock === "busy") {
            result.effects = result.effects.filter((effect) => effect.type !== "offer-takeover");
          }
          break;
        case "wait-and-resume-unchanged":
          if (testInput.type === "lock-acquired" && host.loadedRevision === testInput.revision && send?.type === "send") {
            send.message = { ...send.message, type: "wake" } as typeof send.message;
          }
          break;
        case "restart-after-store-change":
          if (testInput.type === "lock-acquired" && host.loadedRevision !== testInput.revision) result.host.generation--;
          break;
        case "inbox-write-before-delete":
          if (testInput.type === "job-result") result.effects = result.effects.filter((effect) => !(effect.type === "inbox" && effect.action === "delete"));
          break;
        case "job-answer-once":
          if (testInput.type === "job-result" && host.jobs.some((job) => job.job.id === testInput.id && job.state === "complete")) {
            result.effects.push({
              type: "send",
              message: { v: 1, now: testInput.now, type: "answer", id: testInput.id, result: testInput.answer },
              generation: host.generation,
            });
          }
          break;
        case "cancel-waiting-answer":
          if (testInput.type === "reply" && !("unsupportedVersion" in testInput.reply) && testInput.reply.cancel?.length &&
              send?.type === "send" && send.message.type === "answer") {
            send.message.result = { ok: false, error: "timed-out" };
          }
          break;
        case "timeout-drops-late-result":
          if (testInput.type === "job-result" && host.jobs.some((job) => job.job.id === testInput.id &&
              job.answer && !job.answer.ok && (job.answer.error === "cancelled" || job.answer.error === "timed-out"))) {
            result.effects.push({
              type: "send",
              message: { v: 1, now: testInput.now, type: "answer", id: testInput.id, result: testInput.answer },
              generation: host.generation,
            });
          }
          break;
        case "unknown-job-unsupported":
          if (testInput.type === "reply" && !("unsupportedVersion" in testInput.reply) &&
              testInput.reply.jobs?.some((job) => job.kind === "future.kind")) {
            result.effects = result.effects.filter((effect) => !(effect.type === "send" && effect.message.type === "answer" &&
              !effect.message.result.ok && effect.message.result.error === "unsupported"));
          }
          break;
        case "wake-replaced":
          if (testInput.type === "reply" && !("unsupportedVersion" in testInput.reply) &&
              testInput.reply.wakeAt !== undefined && host.wakeAt !== null) result.host.wakeAt = host.wakeAt;
          break;
        case "wake-cleared":
          if (testInput.type === "reply" && !("unsupportedVersion" in testInput.reply) &&
              testInput.reply.wakeAt === undefined && host.wakeAt !== null) result.host.wakeAt = host.wakeAt;
          break;
        case "closing-writes-and-finish":
          if (testInput.type === "reply" && result.host.phase === "closing") result.effects = result.effects.filter((effect) => effect.type !== "start-job");
          break;
        case "closing-cancels-open-jobs":
          if (testInput.type === "reply" && result.host.phase === "closing") result.effects = result.effects.filter((effect) => effect.type !== "cancel-job");
          break;
        case "version-update-required":
          if (testInput.type === "version-mismatch" || testInput.type === "reply") result.effects = result.effects.filter((effect) => effect.type !== "fallback");
          break;
        case "web-brain-restart-generation":
          if (testInput.type === "brain-fault" && host.platform === "web") result.host.generation--;
          break;
        case "phone-fault-fallback":
          if (testInput.type === "brain-fault" && host.platform === "phone") result.effects = result.effects.filter((effect) => effect.type !== "fallback");
          break;
        case "event-checked-in-turn":
          // Checked when it arrived instead: a press that was fine then goes to the brain now.
          if (testInput.type === "reply") {
            const waiting = previous.queue.find((item) => item.type === "queued-event");
            const refused = result.effects.findIndex((effect) => effect.type === "refuse-event");
            if (refused >= 0 && waiting?.type === "queued-event") {
              result.effects.splice(refused, 1, { type: "send", message: waiting.message, generation: host.generation });
            }
          }
          break;
        case "event-held-while-waiting":
          if (testInput.type === "event" && host.phase === "waiting") result.host.queue = result.host.queue.filter((item) => item.type !== "queued-event");
          break;
        case "event-handed-back-when-brain-stops":
          if (testInput.type === "brain-fault") result.effects = result.effects.filter((effect) => effect.type !== "refuse-event");
          break;
        case "bad-tree-not-drawn-jobs-run":
          // The whole reply is thrown away with its tree.
          if (result.effects.some((effect) => effect.type === "report" && effect.reason.startsWith("/children"))) {
            result.effects = result.effects.filter((effect) => effect.type !== "start-job");
          }
          break;
        case "focus-and-say-need-their-screen":
          if (testInput.type === "reply" && !("unsupportedVersion" in testInput.reply) && testInput.reply.focus !== undefined &&
              result.effects.some((effect) => effect.type === "report")) {
            result.effects.push({ type: "focus", id: testInput.reply.focus });
          }
          break;
        case "event-checked-against-what-was-drawn":
        case "last-words-of-a-gone-field-once":
        case "foreground-only-watchdog":
        case "persistent-failure-count":
        case "wake-after-sleep":
        case "lossless-timestamps":
        case "queued-message-order":
          break;
      }
      return result;
    };
    const failures = checkReferenceCases(cases, transition);
    const coveredIds = cases.cases.filter((entry) => entry.covers.includes(rule)).map((entry) => entry.id);
    assert.ok(failures.some((failure) => coveredIds.some((id) => failure.startsWith(`${id}[`))),
      `${rule} was not detected in ${coveredIds.join(", ")}: ${failures.join("\n")}`);
  }
});

test("only a stopped start counts toward the repeated-start fallback", () => {
  const start = (now: number) => createStart(now, Buffer.alloc(32, now).toString("base64"));
  let host = createReferenceHost("web", [10]);
  host = stepReferenceHost(host, {
    type: "open", platform: "web", now: 30, lock: "acquired", revision: 1, start: start(30),
  }).host;
  const started = stepReferenceHost(host, { type: "reply", now: 31, reply: { v: 1 } });
  assert.deepEqual(started.effects, [{ type: "persist-failures", failures: [] }]);
  host = stepReferenceHost(started.host, {
    type: "message",
    message: { v: 1, now: 32, type: "device", change: "network", value: "offline" },
  }).host;

  for (const now of [33, 36]) {
    const fault = stepReferenceHost(host, { type: "brain-fault", now, start: start(now) });
    assert.equal(fault.effects.some((effect) => effect.type === "persist-failures"), false);
    assert.equal(fault.effects.some((effect) => effect.type === "fallback" && effect.reason === "repeated-failure"), false);
    host = stepReferenceHost(fault.host, { type: "reply", now: now + 1, reply: { v: 1 } }).host;
    if (now === 33) {
      host = stepReferenceHost(host, {
        type: "message",
        message: { v: 1, now: 35, type: "device", change: "network", value: "online" },
      }).host;
    }
  }
});

test("background hosts reacquire for errands and closing", () => {
  const start = (now: number) => createStart(now, Buffer.alloc(32, now).toString("base64"));
  let host = createReferenceHost("phone");
  host = stepReferenceHost(host, {
    type: "open", platform: "phone", now: 1, lock: "acquired", revision: 1, start: start(1),
  }).host;
  host = stepReferenceHost(host, { type: "reply", now: 2, reply: { v: 1 } }).host;
  host = stepReferenceHost(host, {
    type: "message", message: { v: 1, now: 3, type: "life", state: "background" },
  }).host;
  host = stepReferenceHost(host, { type: "reply", now: 4, reply: { v: 1 } }).host;

  const arrived = stepReferenceHost(host, {
    type: "inbox-arrived", now: 5, entry: { id: "background-entry", value: { task: "sync" } },
  });
  assert.deepEqual(arrived.effects.map((effect) => effect.type), ["inbox", "lock"]);
  host = arrived.host;
  const errand = stepReferenceHost(host, { type: "lock-acquired", now: 6, revision: 1, start: start(6) });
  assert.deepEqual(errand.effects.map((effect) => effect.type), ["lock", "send"]);
  assert.equal(errand.effects.some((effect) => effect.type === "send" && effect.message.type === "errand"), true);
  host = stepReferenceHost(errand.host, { type: "reply", now: 7, reply: { v: 1 } }).host;

  const closing = stepReferenceHost(host, {
    type: "message", message: { v: 1, now: 8, type: "life", state: "closing" },
  });
  assert.deepEqual(closing.effects, [{ type: "lock", action: "acquire" }]);
  host = stepReferenceHost(closing.host, { type: "lock-acquired", now: 9, revision: 1, start: start(9) }).host;
  assert.equal(host.active?.type, "life");
  assert.equal(host.active?.type === "life" && host.active.state, "closing");
  const stopped = stepReferenceHost(host, { type: "reply", now: 10, reply: { v: 1 } });
  assert.equal(stopped.host.phase, "stopped");
});

test("an event is refused, not lost, when nothing can answer it", () => {
  const button = { id: "add", component: "Screen.Button", props: { label: "Add" }, children: [] };
  const press = { type: "event" as const, message: { v: 1 as const, now: 9, type: "event" as const, id: "add", event: "press" }, drawn: button };
  // No screen has been drawn yet, so nobody can have pressed anything on it.
  let host = stepReferenceHost(createReferenceHost("phone"), {
    type: "open", platform: "phone", now: 1, lock: "acquired", revision: 1, start: createStart(1, Buffer.alloc(32, 1).toString("base64")),
  }).host;
  host = stepReferenceHost(host, { type: "reply", now: 2, reply: { v: 1 } }).host;
  assert.deepEqual(stepReferenceHost(host, press).effects, [{ type: "refuse-event", id: "add", event: "press" }]);
  // The app's own fallback is showing.
  host = stepReferenceHost(host, { type: "brain-fault", now: 3 }).host;
  assert.equal(host.phase, "fallback");
  assert.deepEqual(stepReferenceHost(host, press).effects, [{ type: "refuse-event", id: "add", event: "press" }]);
});
