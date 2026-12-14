import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const workflow = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
const alert = workflow.split("\n  red-main:\n")[1] ?? "";

test("CI runs every six hours off the hour and supports dispatch on standard runners", () => {
  assert.match(workflow, /schedule:\n    - cron: "37 \*\/6 \* \* \*"/);
  assert.match(workflow, /^  workflow_dispatch:/m);
  const runners = [...workflow.matchAll(/runs-on: (.+)/g)].map((match) => match[1]);
  assert.ok(runners.length > 0);
  assert.ok(runners.every((runner) => runner === "ubuntu-latest" || runner === "macos-latest"));
});

test("the alert waits for every CI job, runs after failure, and alone can write issues", () => {
  const jobs = [...workflow.matchAll(/^  ([\w-]+):\n/gm)].map((match) => match[1])
    .filter((name) => !["pull_request", "push", "schedule", "workflow_dispatch"].includes(name!));
  const needs = alert.match(/needs: \[([^\]]+)\]/)?.[1]?.split(", ");
  assert.deepEqual(needs?.sort(), jobs.filter((name) => name !== "red-main").sort());
  assert.match(alert, /if: always\(\) && \(github\.event_name == 'schedule' \|\| github\.event_name == 'workflow_dispatch'\)/);
  assert.match(alert, /permissions:\n      issues: write/);
  assert.equal(workflow.match(/issues: write/g)?.length, 1);
  assert.match(workflow, /^permissions:\n  contents: read\n/m);
  assert.match(alert, /concurrency:\n      group: red-main\n      cancel-in-progress: false/);
  assert.match(alert, /NEEDS: \$\{\{ toJSON\(needs\) \}\}/);
  assert.match(alert, /uses: actions\/github-script@v8/);
  assert.match(alert, /github-token: \$\{\{ github\.token \}\}/);
  assert.doesNotMatch(alert, /actions\/checkout|secrets\./);
});

test("the advisory gate audits the committed lockfile on every run with a pinned, checksummed cargo-audit", () => {
  const gate = workflow.split("\n  rust-advisories:\n")[1]?.split(/\n  [\w-]+:\n/)[0] ?? "";
  assert.ok(gate, "ci.yml has a rust-advisories job");
  assert.doesNotMatch(gate, /^    if:/m);
  assert.match(gate, /^          VERSION: \d+\.\d+\.\d+$/m);
  assert.match(gate, /^          SHA256: [0-9a-f]{64}$/m);
  assert.match(gate, /sha256sum --check --strict/);
  assert.match(gate, /run: cargo audit --file rust\/ouro-ax\/Cargo\.lock --no-yanked --deny warnings$/m);
});

type Result = "success" | "failure" | "cancelled" | "skipped";
type Request = Record<string, unknown>;

async function runAlert({
  event = "schedule",
  ref = "refs/heads/main",
  results = {
    attribution: "skipped", parity: "failure", test: "success", "rust-ax-core": "success", "rust-advisories": "success",
    apple: "success",
  },
  issues = [] as { number: number }[],
  labelExists = true,
  labelError = 404,
}: {
  event?: string;
  ref?: string;
  results?: Record<string, Result>;
  issues?: { number: number }[];
  labelExists?: boolean;
  labelError?: number;
} = {}) {
  const script = alert.match(/          script: \|\n([\s\S]*)/)?.[1];
  assert.ok(script, "red-main has an executable github-script step");
  const calls: { method: string; args: Request }[] = [];
  const messages: string[] = [];
  const api = Object.fromEntries(["createLabel", "create", "createComment", "update"].map((method) => [
    method, async (args: Request) => { calls.push({ method, args }); },
  ]));
  const listForRepo = async () => {};
  const github = {
    rest: { issues: {
      ...api,
      listForRepo,
      getLabel: async () => {
        if (!labelExists) throw Object.assign(new Error("label lookup failed"), { status: labelError });
      },
    } },
    paginate: async (method: unknown, args: Request) => {
      assert.equal(method, listForRepo);
      assert.deepEqual(JSON.parse(JSON.stringify(args)), {
        owner: "ourostack", repo: "ouro-ui-core", labels: "red-main", state: "open", per_page: 100,
      });
      return issues;
    },
  };
  await runInNewContext(`(async () => {\n${script}\n})()`, {
    github,
    core: { info: (message: string) => messages.push(message) },
    context: {
      repo: { owner: "ourostack", repo: "ouro-ui-core" },
      eventName: event,
      ref,
      serverUrl: "https://github.com",
      runId: 123,
      runNumber: 42,
    },
    process: { env: { NEEDS: JSON.stringify(
      Object.fromEntries(Object.entries(results).map(([job, result]) => [job, { result }])),
    ) } },
  });
  return { calls: JSON.parse(JSON.stringify(calls)) as typeof calls, messages };
}

test("failure opens a labelled issue naming every failed job and the run", async () => {
  const { calls } = await runAlert({
    results: {
      attribution: "skipped", parity: "failure", test: "failure", "rust-ax-core": "failure", "rust-advisories": "failure",
      apple: "success",
    },
    labelExists: false,
  });
  assert.deepEqual(calls.map(({ method }) => method), ["createLabel", "create"]);
  assert.equal(calls[0]?.args.name, "red-main");
  assert.deepEqual(calls[1]?.args.labels, ["red-main"]);
  assert.match(String(calls[1]?.args.body), /parity/);
  assert.match(String(calls[1]?.args.body), /test/);
  assert.match(String(calls[1]?.args.body), /rust-ax-core/);
  assert.match(String(calls[1]?.args.body), /rust-advisories/);
  assert.match(String(calls[1]?.args.body), /https:\/\/github.com\/ourostack\/ouro-ui-core\/actions\/runs\/123/);
});

test("repeated failure comments on the existing issue rather than opening another", async () => {
  const { calls } = await runAlert({ event: "workflow_dispatch", issues: [{ number: 7 }] });
  assert.deepEqual(calls.map(({ method }) => method), ["createComment"]);
  assert.equal(calls[0]?.args.issue_number, 7);
  assert.match(String(calls[0]?.args.body), /parity/);
  assert.match(String(calls[0]?.args.body), /actions\/runs\/123/);
});

const passing = {
  attribution: "skipped", parity: "success", test: "success", "rust-ax-core": "success", "rust-advisories": "success",
  apple: "success",
} as const;

test("a passing scheduled run comments with the recovery link and closes the tracked issue", async () => {
  const { calls } = await runAlert({ results: passing, issues: [{ number: 7 }] });
  assert.deepEqual(calls.map(({ method }) => method), ["createComment", "update"]);
  assert.match(String(calls[0]?.args.body), /actions\/runs\/123/);
  assert.equal(calls[1]?.args.issue_number, 7);
  assert.equal(calls[1]?.args.state, "closed");
});

test("a healthy schedule with no open issue makes no changes", async () => {
  assert.deepEqual((await runAlert({ results: passing })).calls, []);
});

test("manual success, cancellation, and skipped checks do not close an incident", async () => {
  for (const options of [
    { event: "workflow_dispatch", results: passing },
    { results: { ...passing, test: "cancelled" as const } },
    { results: { ...passing, "rust-ax-core": "cancelled" as const } },
    { results: { ...passing, "rust-advisories": "cancelled" as const } },
    { results: { ...passing, apple: "skipped" as const } },
  ]) {
    assert.deepEqual((await runAlert({ ...options, issues: [{ number: 7 }] })).calls, []);
  }
});

test("off-main dispatch exercises the result path without touching issues", async () => {
  const { calls, messages } = await runAlert({ event: "workflow_dispatch", ref: "refs/heads/feature" });
  assert.deepEqual(calls, []);
  assert.match(messages.join("\n"), /parity/);
  assert.match(messages.join("\n"), /refs\/heads\/feature/);
});

test("label lookup permission errors are not mistaken for a missing label", async () => {
  await assert.rejects(runAlert({ labelExists: false, labelError: 403 }), /label lookup failed/);
});
