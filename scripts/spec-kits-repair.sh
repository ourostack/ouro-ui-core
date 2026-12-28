#!/usr/bin/env bash
set -euo pipefail

branch="automation/spec-kits"
node scripts/spec-kits.mts
number="$(gh pr list --base main --head "$branch" --json number --jq '.[0].number // empty')"

if git diff --quiet -- standard/hx/components; then
  if [ -n "$number" ]; then
    echo "::error::The spec-kits pull request #$number is still open, but main needs no corrections."
    exit 1
  fi
  exit 0
else
  status=$?
  [ "$status" -eq 1 ] || exit "$status"
fi

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
old="$(git ls-remote --heads origin "refs/heads/$branch" | cut -f1)"
git switch -q -C "$branch"
git add -- standard/hx/components/*.spec.json
git commit -qm "Update native kit component notes"
git push -q --force-with-lease="refs/heads/$branch:$old" origin "HEAD:refs/heads/$branch"
head="$(git rev-parse HEAD)"
if [ -z "$number" ]; then
  gh pr create --base main --head "$branch" --title "Update native kit component notes" \
    --body "Updates the notes from the native kits using \`node scripts/spec-kits.mts\`."
  number="$(gh pr list --base main --head "$branch" --json number --jq '.[0].number // empty')"
  [ -n "$number" ] || { echo "::error::The spec-kits pull request was not found."; exit 1; }
fi

state=""
for _ in $(seq 90); do
  result="$(gh run list --workflow ci.yml --event pull_request --commit "$head" --limit 1 \
    --json databaseId,status,conclusion --jq '.[0] // empty | "\(.databaseId) \(if .status == "completed" then .conclusion else .status end)"')"
  read -r run state <<< "$result"
  case "$state" in
    success) break ;;
    action_required) gh api -X POST "repos/$GH_REPO/actions/runs/$run/approve" > /dev/null ;;
    failure | cancelled | timed_out | startup_failure | skipped | neutral | stale)
      echo "::error::CI ended in $state on $branch."
      exit 1 ;;
  esac
  sleep 20
done
[ "$state" = success ] || { echo "::error::CI did not finish on $branch in 30 minutes."; exit 1; }

for try in 1 2 3 4 5; do
  if gh pr merge "$number" --squash --match-head-commit "$head" \
    --subject "Update native kit component notes (#$number)" \
    --body "Updates the notes using node scripts/spec-kits.mts."; then
    exit 0
  fi
  [ "$try" -lt 5 ] || exit 1
  sleep 15
done
