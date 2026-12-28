import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

const script = new URL("../scripts/spec-kits-repair.sh", import.meta.url);
const workflow = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");

function repair(options: Record<string, string> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "spec-kits-repair-test-"));
  const mock = `#!/usr/bin/env bash
set -eu
echo "\${0##*/} $*" >> "$LOG"
case "\${0##*/}:$*" in
  node:*) exit "\${NODE_STATUS:-0}" ;;
  git:diff*) exit "\${DIFF_STATUS:-1}" ;;
  git:ls-remote*) printf 'oldhead\\trefs/heads/automation/spec-kits\\n' ;;
  git:rev-parse*) echo newhead ;;
  gh:pr\\ list*)
    if [ -f "$LOG.pr" ]; then echo 17; else touch "$LOG.pr"; [ "\${EXISTING:-0}" = 0 ] || echo 17; fi ;;
  gh:run\\ list*)
    [ "\${LOOKUP_FAIL:-0}" = 0 ] || exit 1
    if [ "\${APPROVAL:-0}" = 1 ] && [ ! -f "$LOG.approved" ]; then echo "23 action_required"
    else echo "23 \${CI_STATE:-success}"; fi ;;
  gh:api*) touch "$LOG.approved" ;;
  gh:pr\\ merge*) exit "\${MERGE_STATUS:-0}" ;;
esac
`;
  try {
    for (const command of ["node", "git", "gh", "sleep"]) {
      writeFileSync(join(dir, command), mock, { mode: 0o755 });
    }
    const log = join(dir, "calls");
    const result = spawnSync("bash", [script.pathname], {
      env: { ...process.env, ...options, PATH: `${dir}:${process.env.PATH}`, LOG: log, GH_REPO: "owner/repo" },
      encoding: "utf8",
    });
    return { status: result.status, output: result.stdout + result.stderr, calls: readFileSync(log, "utf8") };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("the job repairs only main and keeps the non-main check", () => {
  const job = workflow.split("\n  spec-kits:\n")[1]?.split("\n  red-main:\n")[0] ?? "";
  assert.match(job, /group: spec-kits/);
  assert.match(job, /actions: write/);
  assert.match(job, /contents: write/);
  assert.match(job, /pull-requests: write/);
  assert.match(job, /persist-credentials: \$\{\{ github\.ref == 'refs\/heads\/main' \}\}/);
  assert.match(job, /if: github\.ref == 'refs\/heads\/main'[\s\S]*bash scripts\/spec-kits-repair\.sh/);
  assert.match(job, /if: github\.ref != 'refs\/heads\/main'\n        run: node scripts\/spec-kits\.mts --check/);
});

test("a stale note creates a PR, approves held CI and merges only its tested head", () => {
  const result = repair({ APPROVAL: "1" });
  assert.equal(result.status, 0, result.output);
  assert.match(result.calls, /git push -q --force-with-lease=refs\/heads\/automation\/spec-kits:oldhead origin HEAD:refs\/heads\/automation\/spec-kits/);
  assert.match(result.calls, /gh pr create --base main --head automation\/spec-kits/);
  assert.match(result.calls, /gh api -X POST repos\/owner\/repo\/actions\/runs\/23\/approve/);
  assert.match(result.calls, /gh run list --workflow ci\.yml --event pull_request --commit newhead/);
  assert.match(result.calls, /gh pr merge 17 --squash --match-head-commit newhead/);
});

test("an existing repair PR is reused; no change needs no PR", () => {
  const existing = repair({ EXISTING: "1" });
  assert.equal(existing.status, 0, existing.output);
  assert.doesNotMatch(existing.calls, /gh pr create/);
  assert.match(existing.calls, /gh pr merge 17/);
  const clean = repair({ DIFF_STATUS: "0" });
  assert.equal(clean.status, 0, clean.output);
  assert.doesNotMatch(clean.calls, /git push|gh pr create|gh pr merge/);
});

test("unreadable kits, unresolved PRs, failed CI and failed merges fail the job", () => {
  const unreadable = repair({ NODE_STATUS: "1" });
  assert.notEqual(unreadable.status, 0);
  assert.doesNotMatch(unreadable.calls, /gh |git push/);
  const unresolved = repair({ DIFF_STATUS: "0", EXISTING: "1" });
  assert.notEqual(unresolved.status, 0);
  assert.match(unresolved.output, /still open/);
  const failed = repair({ CI_STATE: "failure" });
  assert.notEqual(failed.status, 0);
  assert.doesNotMatch(failed.calls, /gh pr merge/);
  const lookup = repair({ LOOKUP_FAIL: "1" });
  assert.notEqual(lookup.status, 0);
  assert.doesNotMatch(lookup.calls, /gh pr merge/);
  const waiting = repair({ CI_STATE: "in_progress" });
  assert.notEqual(waiting.status, 0);
  assert.match(waiting.output, /did not finish/);
  const unmerged = repair({ MERGE_STATUS: "1" });
  assert.notEqual(unmerged.status, 0);
  assert.equal(unmerged.calls.match(/gh pr merge/g)?.length, 5);
});
