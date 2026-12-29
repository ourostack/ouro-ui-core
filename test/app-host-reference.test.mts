import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  checkReferenceCases,
  createReferenceHost,
  createStart,
  replayReferenceCases,
  stepReferenceHost,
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
  uncovered.cases[0]!.covers = [];
  assert.ok(checkReferenceCases(uncovered).some((problem) => problem === "coverage: no case covers serialized-messages"));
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
