import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  APP_HOST_VERSION, INT64_MAX, INT64_MIN, JOB_ERRORS, JOB_ERRORS_BY_KIND,
  messageProblems, packAppHost, parseAppHostJson, replyProblems, replyTreeProblems, stringifyAppHostJson, unpackAppHostMessage, unpackAppHostReply,
  type AppHostPacket, type Json, type Message, type Reply,
} from "../src/app-host.mts";
import { screenCatalog } from "../src/screen.mts";

const a = new Uint8Array([97]);
const envelope = { v: APP_HOST_VERSION, now: 0 };
const london = {
  name: "Europe/London", from: 1704067200000, until: 1735689600000, offsetSeconds: 0,
  transitions: [{ at: 1711846800000, offsetSeconds: 3600 }, { at: 1729990800000, offsetSeconds: 0 }],
};

test("calendar context is complete, ordered and updated as a whole", () => {
  const device = { ...start.device, timeZone: london, firstDayOfWeek: 1 };
  assert.deepEqual(messageProblems({ ...start, device }), []);
  assert.deepEqual(messageProblems({ ...envelope, type: "device", change: "timeZone", value: london }), []);
  assert.deepEqual(messageProblems({ ...envelope, type: "device", change: "firstDayOfWeek", value: 7 }), []);
  for (const zone of [
    "Europe/London",
    { ...london, name: "" },
    { ...london, from: 0.5 },
    { ...london, until: INT64_MAX + 1n },
    { ...london, until: london.from },
    { ...london, offsetSeconds: 1.5 },
    { ...london, offsetSeconds: 86400 },
    { ...london, offsetSeconds: -86400 },
    { ...london, transitions: null },
    { ...london, transitions: [...london.transitions].reverse() },
    { ...london, transitions: [london.transitions[0], london.transitions[0]] },
    { ...london, transitions: [{ at: london.until, offsetSeconds: 0 }] },
    { ...london, transitions: [{ at: london.from, offsetSeconds: 0 }] },
    { ...london, transitions: [{ at: london.transitions[0]!.at, offsetSeconds: 86400 }] },
  ]) {
    assert.notDeepEqual(messageProblems({ ...start, device: { ...device, timeZone: zone } }), []);
    assert.notDeepEqual(messageProblems({ ...envelope, type: "device", change: "timeZone", value: zone }), []);
  }
  for (const firstDayOfWeek of [0, 8, 1.5, "1", null]) {
    assert.notDeepEqual(messageProblems({ ...start, device: { ...device, firstDayOfWeek } }), []);
    assert.notDeepEqual(messageProblems({ ...envelope, type: "device", change: "firstDayOfWeek", value: firstDayOfWeek }), []);
  }
  const { firstDayOfWeek: _first, ...withoutWeekStart } = device;
  assert.notDeepEqual(messageProblems({ ...start, device: withoutWeekStart }), []);
  assert.notDeepEqual(messageProblems({ ...start, v: 2 }), []);
});

test("calendar packets preserve signed 64-bit interval and transition timestamps", () => {
  const zone = {
    name: "UTC", from: INT64_MIN, until: INT64_MAX, offsetSeconds: 0,
    transitions: [{ at: 9007199254740993n, offsetSeconds: 3600 }],
  };
  const messages: Message[] = [
    { ...start, device: { ...start.device, timeZone: zone } },
    { ...envelope, type: "device", change: "timeZone", value: zone },
  ];
  for (const message of messages) {
    assert.deepEqual(messageProblems(message), []);
    const decoded = unpackAppHostMessage(packAppHost(message));
    assert.deepEqual(decoded, message);
    assert.deepEqual(messageProblems(decoded), []);
  }
  for (const at of [zone.from, zone.until, 9007199254740992]) {
    assert.notDeepEqual(messageProblems({
      ...envelope, type: "device", change: "timeZone",
      value: { ...zone, transitions: [{ at, offsetSeconds: 3600 }] },
    }), []);
  }
});

test("calendar offsets preserve local days and weeks at midnight and clock changes", () => {
  const losAngeles = {
    name: "America/Los_Angeles", from: london.from, until: london.until, offsetSeconds: -28800,
    transitions: [{ at: 1710064800000, offsetSeconds: -25200 }, { at: 1730624400000, offsetSeconds: -28800 }],
  };
  const local = (zone: typeof london, instant: string) => {
    const utc = Date.parse(instant);
    const offset = zone.transitions.filter(({ at }) => at <= utc).at(-1)?.offsetSeconds ?? zone.offsetSeconds;
    return new Date(utc + offset * 1000);
  };
  for (const zone of [london, losAngeles]) {
    const formatter = new Intl.DateTimeFormat("en-CA", { timeZone: zone.name, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    for (const { at } of zone.transitions) {
      for (const instant of [at - 1, at, at + 1]) {
        const shifted = local(zone, new Date(instant).toISOString());
        const parts = Object.fromEntries(formatter.formatToParts(instant).map(({ type, value }) => [type, value]));
        assert.equal(shifted.toISOString().slice(0, 16), `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`);
      }
    }
  }
  const day = (zone: typeof london, instant: string) => Math.floor(local(zone, instant).getTime() / 86400000);
  const week = (zone: typeof london, instant: string, first: number) => {
    const date = local(zone, instant);
    return day(zone, instant) - ((date.getUTCDay() + 6 - (first - 1) + 7) % 7);
  };
  assert.equal(day(london, "2024-07-01T22:30:00Z") + 1, day(london, "2024-07-01T23:30:00Z"));
  assert.equal(day(losAngeles, "2024-07-01T06:30:00Z") + 1, day(losAngeles, "2024-07-01T07:30:00Z"));
  for (const [zone, before, after] of [
    [london, "2024-03-31T00:30:00Z", "2024-04-01T00:30:00Z"],
    [london, "2024-10-27T00:30:00Z", "2024-10-28T00:30:00Z"],
    [losAngeles, "2024-03-10T08:30:00Z", "2024-03-11T07:30:00Z"],
    [losAngeles, "2024-11-03T07:30:00Z", "2024-11-04T08:30:00Z"],
  ] as const) assert.equal(day(zone, after) - day(zone, before), 1);
  for (const zone of [london, losAngeles]) {
    const saturday = "2024-06-29T12:00:00Z", sunday = "2024-06-30T12:00:00Z", monday = "2024-07-01T12:00:00Z";
    assert.equal(week(zone, saturday, 1), week(zone, sunday, 1));
    assert.notEqual(week(zone, sunday, 1), week(zone, monday, 1));
    assert.notEqual(week(zone, saturday, 7), week(zone, sunday, 7));
    assert.equal(week(zone, sunday, 7), week(zone, monday, 7));
  }
});
const start: Extract<Message, { type: "start" }> = {
  ...envelope, type: "start", capabilities: ["request", "file-write"], link: null,
  seed: new Uint8Array(32),
  device: { timeZone: { name: "UTC", from: -8640000000000000, until: 8640000000000000, offsetSeconds: 0, transitions: [] }, firstDayOfWeek: 7, language: "en", network: "online", textSize: 1, reducedMotion: false },
};

test("accepts every non-screen message and device change", () => {
  const messages: Message[] = [
    start,
    { ...envelope, type: "answer", id: "job", result: { ok: true, value: { count: 1 } } },
    ...JOB_ERRORS.map((error): Message => ({ ...envelope, type: "answer", id: "job", result: { ok: false, error } })),
    { ...envelope, type: "wake" },
    { ...envelope, type: "errand", id: "entry-1", value: { link: "app:open" } },
    ...(["foreground", "background", "closing"] as const).map((state): Message => ({ ...envelope, type: "life", state })),
    { ...envelope, type: "device", change: "link", value: "app:open" },
    { ...envelope, type: "device", change: "push", value: { message: "hello" } },
    { ...envelope, type: "device", change: "back" },
    { ...envelope, type: "device", change: "timeZone", value: start.device.timeZone },
    { ...envelope, type: "device", change: "language", value: "en" },
    { ...envelope, type: "device", change: "network", value: "offline" },
    { ...envelope, type: "device", change: "textSize", value: 1.5 },
    { ...envelope, type: "device", change: "reducedMotion", value: true },
    { ...start, device: { ...start.device, foldedShut: true } },
    { ...envelope, type: "device", change: "foldedShut", value: false },
  ];
  for (const message of messages) assert.deepEqual(messageProblems(message), [], JSON.stringify(message));
});

test("accepts each concrete job and unknown kinds for unsupported answers", () => {
  const reply: Reply = {
    v: APP_HOST_VERSION, wakeAt: 123, focus: "button", say: "Ready", cancel: ["old"],
    jobs: [
      { id: "1", kind: "request", input: { url: "https://example.test", method: "POST", headers: {}, body: a, retryable: true, idempotencyKey: "once" } },
      { id: "2", kind: "file-read", input: { path: "log" } },
      { id: "3", kind: "file-write", input: { path: "log", bytes: a }, finish: true },
      { id: "4", kind: "file-delete", input: { path: "log" } },
      { id: "5", kind: "setting-read", input: { key: "theme" } },
      { id: "6", kind: "setting-write", input: { key: "theme", value: "dark" } },
      { id: "7", kind: "key-read", input: { key: "secret" } },
      { id: "8", kind: "key-write", input: { key: "secret", bytes: a } },
      { id: "9", kind: "random", input: { count: 32 } },
      { id: "10", kind: "action", input: { name: "save", input: {} } },
      { id: "11", kind: "App.custom", input: { value: 3 } },
      { id: "12", kind: "file-list", input: { folder: "logs" } },
      { id: "13", kind: "file-list", input: { folder: "" } },
      { id: "14", kind: "setting-delete", input: { key: "theme" } },
      { id: "15", kind: "key-delete", input: { key: "secret" } },
      { id: "16", kind: "share", input: { text: "Join me" } },
      { id: "17", kind: "share", input: { url: "https://example.com/i/ab?c=d#e", text: "Join me", subject: "An invite" } },
      { id: "18", kind: "compose", input: { to: "+1 (555) 010-0100", text: "Join me" } },
      { id: "19", kind: "compose", input: { text: "Join me", subject: "An invite" } },
    ],
  };
  assert.deepEqual(replyProblems(reply), []);
  assert.deepEqual(replyProblems({ v: APP_HOST_VERSION, jobs: [{ id: "12", kind: "future.kind", input: null }] }), []);
});

test("rejects malformed envelopes, seeds, answers, and screen shapes", () => {
  for (const input of [
    { ...start, v: 1 }, { ...start, now: 0.5 }, { ...start, now: Number.MAX_SAFE_INTEGER + 1 },
    { ...start, seed: new Uint8Array(31) }, { ...start, seed: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=" },
    { ...start, device: { ...start.device, textSize: 0 } },
    { ...start, device: { ...start.device, foldedShut: "closed" } },
    { ...envelope, type: "device", change: "foldedShut" },
    { ...envelope, type: "answer", id: "j", result: { ok: true } },
    { ...envelope, type: "answer", id: "j", result: { ok: false, error: "other" } },
    { ...envelope, type: "answer", id: "j", result: { ok: false, error: "offline", value: null } },
    { ...envelope, type: "device", change: "back", value: null },
    { ...envelope, type: "event" },
  ]) assert.notDeepEqual(messageProblems(input), [], JSON.stringify(input));
});

test("lets bytes be only where a message has a field for them", () => {
  const answer = (value: unknown) => ({ ...envelope, type: "answer", id: "a", result: { ok: true, value } });
  assert.deepEqual(messageProblems(answer(a)), []);
  assert.deepEqual(messageProblems(answer({ status: 200, headers: {}, body: a })), []);
  for (const wrong of [
    answer({ deep: a }), answer([a]),
    { ...envelope, type: "event", id: "add", event: "edit", value: { text: a } },
    { ...envelope, type: "errand", id: "push", value: { bytes: a } },
  ]) assert.notDeepEqual(messageProblems(wrong), [], JSON.stringify(wrong));
});

test("refuses only the job when a reply comes without its bytes", () => {
  const json = `{"v":${APP_HOST_VERSION},"jobs":[{"id":"a","kind":"file-write","input":{"path":"/log","bytes":0}}]}`;
  for (const bytes of [undefined, null, {}, ["e30="]]) {
    assert.deepEqual(replyProblems(unpackAppHostReply({ json, bytes } as unknown as AppHostPacket)), ["$.jobs[0].input.bytes: expected bytes"]);
  }
});

test("represents a brain's version refusal without accepting work in that reply", () => {
  const refusal: Reply = { v: APP_HOST_VERSION, unsupportedVersion: 2 };
  assert.deepEqual(replyProblems(refusal), []);
  assert.notDeepEqual(replyProblems({ v: APP_HOST_VERSION, unsupportedVersion: 0 }), []);
  assert.notDeepEqual(replyProblems({ ...refusal, jobs: [] }), []);
  assert.notDeepEqual(replyProblems({ v: 1 }), []);
});

test("back capability is optional and boolean", () => {
  for (const reply of [{ v: 3 }, { v: 3, canBack: true }, { v: 3, canBack: false }]) {
    assert.deepEqual(replyProblems(reply), []);
  }
  for (const canBack of [null, 0, "true"]) assert.notDeepEqual(replyProblems({ v: 3, canBack }), []);
});

test("parses and serializes signed 64-bit timestamps without rounding", () => {
  const raw = '{"v":3,"now":9007199254740993,"type":"wake"}';
  const parsed = parseAppHostJson(raw) as Message;
  assert.equal(parsed.now, 9007199254740993n);
  assert.deepEqual(messageProblems(parsed), []);
  assert.equal(stringifyAppHostJson(parsed as unknown as Json), raw);
  assert.deepEqual(messageProblems({ ...parsed, now: INT64_MIN }), []);
  assert.deepEqual(replyProblems({ v: 3, wakeAt: INT64_MAX }), []);
  assert.ok(messageProblems({ ...parsed, now: INT64_MIN - 1n }).length > 0);
  assert.ok(replyProblems({ v: 3, wakeAt: INT64_MAX + 1n }).length > 0);
  assert.ok(messageProblems(JSON.parse(raw)).length > 0);
  assert.throws(() => stringifyAppHostJson({ now: Number.MAX_SAFE_INTEGER + 1 } as never));
  assert.throws(() => stringifyAppHostJson({ bytes: a } as never));
});

test("rejects invalid job inputs, duplicate ids and invalid JSON", () => {
  const invalid = [
    { jobs: [{ id: "a", kind: "file-write", input: { path: "log", bytes: "YQ==" } }] },
    { jobs: [{ id: "a", kind: "file-write", input: { path: "log" } }] },
    { jobs: [{ id: "a", kind: "random", input: { count: 0 } }] },
    { jobs: [{ id: "a", kind: "file-list", input: {} }] },
    { jobs: [{ id: "a", kind: "file-list", input: { path: "logs" } }] },
    { jobs: [{ id: "a", kind: "setting-delete", input: { key: "" } }] },
    { jobs: [{ id: "a", kind: "share", input: {} }] },
    { jobs: [{ id: "a", kind: "share", input: { subject: "An invite" } }] },
    { jobs: [{ id: "a", kind: "share", input: { text: " " } }] },
    { jobs: [{ id: "a", kind: "share", input: { url: "http://example.com" } }] },
    { jobs: [{ id: "a", kind: "share", input: { url: "https://" } }] },
    { jobs: [{ id: "a", kind: "share", input: { url: "https://example.com/a b" } }] },
    { jobs: [{ id: "a", kind: "share", input: { url: "/invite" } }] },
    { jobs: [{ id: "a", kind: "compose", input: { to: "+15550100100" } }] },
    { jobs: [{ id: "a", kind: "compose", input: { to: "", text: "Join me" } }] },
    { jobs: [{ id: "a", kind: "compose", input: { to: ["+15550100100"], text: "Join me" } }] },
    { jobs: [{ id: "a", kind: "key-delete", input: { key: "secret", bytes: a } }] },
    { jobs: [{ id: "a", kind: "request", input: { url: "x", method: "GET", headers: { h: 1 }, retryable: false } }] },
    { jobs: [{ id: "a", kind: "request", input: { url: "x", method: "POST", headers: {}, retryable: true } }] },
    { jobs: [{ id: "a", kind: "request", input: { url: "x", method: "GET", headers: {} } }] },
    { jobs: [{ id: "a", kind: "App.test", input: null }, { id: "a", kind: "App.test", input: null }] },
    { cancel: ["a", "a"] },
    { wakeAt: null },
    { jobs: [{ id: "a", kind: "App.test", input: { n: Infinity } }] },
  ];
  for (const fields of invalid) assert.notDeepEqual(replyProblems({ v: APP_HOST_VERSION, ...fields }), []);
  const cyclic: { self?: unknown } = {};
  cyclic.self = cyclic;
  assert.notDeepEqual(messageProblems({ ...envelope, type: "errand", id: "entry-1", value: cyclic }), []);
  assert.notDeepEqual(messageProblems({ ...envelope, type: "errand", id: "entry-1", value: [undefined] }), []);
});

test("checks successful answer values against their originating jobs", () => {
  const answer = (value: unknown) => ({ ...envelope, type: "answer", id: "a", result: { ok: true, value } });
  const checks = [
    [{ id: "a", kind: "request", input: {} }, { status: 200, headers: {}, body: a }, { status: 200, headers: {}, body: "YQ==" }],
    [{ id: "a", kind: "file-read", input: {} }, a, "YQ=="],
    [{ id: "a", kind: "key-read", input: {} }, a, 1],
    [{ id: "a", kind: "file-write", input: {} }, null, true],
    [{ id: "a", kind: "file-delete", input: {} }, null, false],
    [{ id: "a", kind: "file-list", input: {} }, ["may.json", ".hidden", " "], ["logs/may.json"]],
    [{ id: "a", kind: "file-list", input: {} }, [], null],
    [{ id: "a", kind: "file-list", input: {} }, ["a"], ["a", "a"]],
    [{ id: "a", kind: "file-list", input: {} }, ["a"], [""]],
    [{ id: "a", kind: "setting-write", input: {} }, null, {}],
    [{ id: "a", kind: "setting-delete", input: {} }, null, false],
    [{ id: "a", kind: "key-delete", input: {} }, null, a],
    [{ id: "a", kind: "key-write", input: {} }, null, ""],
    [{ id: "a", kind: "share", input: {} }, "sent", true],
    [{ id: "a", kind: "share", input: {} }, "unknown", null],
    [{ id: "a", kind: "compose", input: {} }, "closed", "cancelled"],
    [{ id: "a", kind: "random", input: { count: 1 } }, a, new Uint8Array(2)],
  ] as const;
  for (const [job, good, bad] of checks) {
    assert.deepEqual(messageProblems(answer(good), job), [], job.kind);
    assert.notDeepEqual(messageProblems(answer(bad), job), [], job.kind);
    assert.notDeepEqual(messageProblems({ ...answer(good), id: "other" }, job), [], job.kind);
  }
  assert.deepEqual(messageProblems(answer({ arbitrary: true }), { id: "a", kind: "App.custom", input: null }), []);
  assert.notDeepEqual(messageProblems(answer(a), { id: "a", kind: "App.custom", input: null }), [], "an app's own job is plain JSON");
});

test("checks each job's allowed failures when its kind is known", () => {
  for (const [kind, errors] of Object.entries(JOB_ERRORS_BY_KIND)) {
    const job = { id: "a", kind, input: null };
    for (const error of JOB_ERRORS) {
      const answer = { ...envelope, type: "answer", id: "a", result: { ok: false, error } };
      assert.equal(messageProblems(answer, job).length === 0, (errors as readonly string[]).includes(error), `${kind}: ${error}`);
    }
  }
  assert.deepEqual(messageProblems({ ...envelope, type: "answer", id: "a", result: { ok: false, error: "unsupported" } }, { id: "a", kind: "future", input: null }), []);
});

test("the distribution publishes the protocol and cases with their manifest hashes", async () => {
  execFileSync(process.execPath, ["scripts/build.mts"], { cwd: new URL("../", import.meta.url), stdio: "pipe" });
  const manifest = JSON.parse(await readFile(new URL("../dist/dist-manifest.json", import.meta.url), "utf8")) as { files: Record<string, string> };
  const published = await readFile(new URL("../dist/hx/ouro-app-host.mts", import.meta.url));
  assert.equal(manifest.files["dist/hx/ouro-app-host.mts"], createHash("sha256").update(published).digest("hex"));
  // Its imports are renamed on the way out, so load it from where a kit gets it.
  const shipped = await import(new URL("../dist/hx/ouro-app-host.mts", import.meta.url).href) as { replyTreeProblems: typeof replyTreeProblems };
  assert.equal(shipped.replyTreeProblems(screenCatalog(), { v: APP_HOST_VERSION, tree: null } as unknown as Reply & { tree: never }).length > 0, true);
  const cases = await readFile(new URL("../standard/hx/app-host.cases.json", import.meta.url));
  assert.deepEqual(await readFile(new URL("../dist/hx/app-host.cases.json", import.meta.url)), cases);
  assert.equal(manifest.files["dist/hx/app-host.cases.json"], createHash("sha256").update(cases).digest("hex"));
});

test("an event message has the screen event's shape", () => {
  const event = { ...envelope, type: "event", id: "add", event: "press" };
  assert.deepEqual(messageProblems(event), []);
  assert.deepEqual(messageProblems({ ...event, event: "change", value: { text: "milk", edit: 2 }, origin: "keyboard" }), []);
  assert.deepEqual(messageProblems({ ...event, id: "" }), ["$.id: expected a non-empty string"]);
  assert.deepEqual(messageProblems({ ...event, value: "milk" }), ["$.value: expected an object"]);
  assert.deepEqual(messageProblems({ ...event, origin: "agent" }), ["$.origin: expected pointer or keyboard or assistive-technology"]);
  assert.deepEqual(messageProblems({ ...event, drawn: {} }), ["$.drawn: unexpected field"]);
});

test("a tree that can't be drawn leaves the rest of its reply good", () => {
  const catalog = screenCatalog();
  const add = { id: "add", component: "Screen.Button", props: { label: "Add" }, children: [] };
  const good: Reply = { v: APP_HOST_VERSION, tree: add };
  assert.deepEqual(replyProblems(good), []);
  assert.deepEqual(replyTreeProblems(catalog, good), []);
  assert.deepEqual(replyTreeProblems(catalog, { v: APP_HOST_VERSION }), []);

  const loop: Record<string, unknown> = { ...add, component: "Stack", props: {} };
  loop.children = [loop];
  for (const tree of [null, "add", { ...add, component: "Nothing" }, { ...add, component: "Screen.button" }, loop]) {
    const reply = { v: APP_HOST_VERSION, tree, jobs: [{ id: "1", kind: "file-read", input: { path: "log" } }] };
    assert.deepEqual(replyProblems(reply), []);
    assert.ok(replyTreeProblems(catalog, reply as unknown as Parameters<typeof replyTreeProblems>[1]).length > 0);
  }
  // A whole number that parseAppHostJson had to keep as a bigint can't be in a screen, and mustn't make the check throw.
  const huge = parseAppHostJson('{"v":3,"tree":{"id":"root","component":"Stack","props":{"gap":9007199254740993},"children":[]}}');
  assert.deepEqual(replyTreeProblems(catalog, huge as unknown as Parameters<typeof replyTreeProblems>[1]).map((p) => p.path), ["/props/gap"]);
  for (const reply of [null, 7, "reply", []]) assert.deepEqual(replyTreeProblems(catalog, reply as unknown as Parameters<typeof replyTreeProblems>[1]), []);
  assert.ok(replyProblems({ v: APP_HOST_VERSION, unsupportedVersion: 2, tree: add }).length > 0);
});

test("an errand has an id, and a reply says which are done", () => {
  const errand = { v: APP_HOST_VERSION, now: 1, type: "errand", value: {} };
  assert.deepEqual(messageProblems({ ...errand, id: "push-1" }), []);
  assert.deepEqual(messageProblems(errand), ["$.id: required"]);
  assert.deepEqual(replyProblems({ v: APP_HOST_VERSION, errandsDone: ["push-1", "push-2"] }), []);
  assert.deepEqual(replyProblems({ v: APP_HOST_VERSION, errandsDone: ["push-1", "push-1"] }), ["$.errandsDone: duplicate id"]);
});
