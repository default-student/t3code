#!/usr/bin/env bash
# Merges an upstream tag into the current branch with a merge commit.
# .github/workflows always keeps the fork's state (upstream workflows never come back).
# Conflicts in generated files are resolved by regenerating them; any other
# conflict stops the script with exit code 2 and lists the files.
# Usage: .agents/fork/sync-upstream.sh <upstream-tag>
# Needs: remote "upstream" fetched with tags, Node and vp on PATH, deps installed.
set -euo pipefail

tag="${1:?usage: sync-upstream.sh <upstream-tag>}"
root="$(git rev-parse --show-toplevel)"
cd "$root"

if git merge-base --is-ancestor "$tag" HEAD; then
  echo "Already contains $tag."
  exit 0
fi

generated_pattern='^(pnpm-lock\.yaml|apps/web/src/routeTree\.gen\.ts|apps/(web|mobile)/src/i18n/translations/[^/]+\.json)$'

git merge --no-ff --no-commit "$tag" || true
if ! git rev-parse -q --verify MERGE_HEAD >/dev/null; then
  echo "Merge did not start." >&2
  exit 1
fi

# The fork owns .github/workflows: keep exactly the pre-merge state. This drops upstream's new or
# changed workflows and settles conflicts there (modify/delete included) before counting conflicts.
workflows=.github/workflows
git rm -r -q -f --ignore-unmatch -- "$workflows" >/dev/null
if [[ -n "$(git ls-tree HEAD -- "$workflows")" ]]; then
  git checkout HEAD -- "$workflows"
fi

# Generated files: take upstream's version, regenerate below.
# Read the whole list first: a running `git diff` and `git checkout` in the loop race for index.lock.
mapfile -t conflicted < <(git diff --name-only --diff-filter=U)
for file in "${conflicted[@]}"; do
  [[ -z "$file" ]] && continue
  if [[ "$file" =~ $generated_pattern ]]; then
    git checkout --theirs -- "$file"
    git add -- "$file"
  fi
done

# Context budget: upstream's numbers plus what the fork adds on top of the merge base.
budget=apps/server/src/provider/agentContextBudget.json
if git diff --name-only --diff-filter=U | grep -qx "$budget"; then
  node -e '
    const { execFileSync } = require("node:child_process");
    const show = (stage) => JSON.parse(execFileSync("git", ["show", `:${stage}:${process.argv[1]}`], { encoding: "utf8" }));
    const [base, ours, theirs] = [show(1), show(2), show(3)];
    const merged = { ...theirs };
    for (const key of Object.keys(ours)) {
      const delta = (ours[key] ?? 0) - (base[key] ?? 0);
      if (typeof theirs[key] === "number" && delta > 0) merged[key] = theirs[key] + delta;
    }
    require("node:fs").writeFileSync(process.argv[1], JSON.stringify(merged, null, 2) + "\n");
  ' "$budget"
  git add -- "$budget"
fi

remaining="$(git diff --name-only --diff-filter=U)"
if [[ -n "$remaining" ]]; then
  echo "Conflicts that need a person:" >&2
  echo "$remaining" >&2
  echo "$remaining" > "$(git rev-parse --git-dir)/sync-conflicts"
  exit 2
fi

# Regenerate what the fork adds to generated files.
vp install --no-frozen-lockfile
node .agents/fork/regenerate-route-tree.mjs
node .agents/fork/regenerate-fork-i18n.mjs
git add -A -- pnpm-lock.yaml apps/web/src/routeTree.gen.ts apps/web/src/i18n/translations apps/mobile/src/i18n/translations

bash .agents/fork/check-fork-markers.sh
node scripts/i18n-check.ts

git -c core.hooksPath=/dev/null commit --no-edit -m "Merge upstream $tag"
echo "Merged $tag."
