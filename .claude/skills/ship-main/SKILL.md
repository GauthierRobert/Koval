---
name: ship-main
description: Commit everything on dev, push, merge dev into main, watch the GitHub Actions pipeline on main and fix it until it is green, then bring dev back in line with main. Use when the user types /ship-main or asks to "commit, push, merge to main and make the pipeline green".
disable-model-invocation: true
argument-hint: "[commit message hint]"
allowed-tools:
  - "Bash(git branch *)"
  - "Bash(git status *)"
  - "Bash(git diff *)"
  - "Bash(git log *)"
  - "Bash(git fetch *)"
  - "Bash(git switch *)"
  - "Bash(git merge *)"
  - "Bash(git merge-base *)"
  - "Bash(git add -A)"
  - "Bash(git commit *)"
  - "Bash(git push origin dev)"
  - "Bash(git push origin dev:main)"
  - "Bash(gh run *)"
---

# Ship dev to main

Current state (injected when the skill starts):

- Branch: !`git branch --show-current`
- Changes: !`git status --short`

Hint from the user for the commit message, if any: $ARGUMENTS

Run the steps below in order and don't stop to ask between them. Stop and ask only when a step needs a
decision the user has to make (a merge conflict whose resolution changes behaviour, a failure caused by
infrastructure or secrets rather than code, or a fix that would touch a disabled feature from CLAUDE.md).

## Tools

- Resolve the GitHub CLI once: `GH="$(command -v gh || echo "/c/Program Files/GitHub CLI/gh.exe")"`
  (on the Windows workstation `gh` is not on PATH), then call `"$GH"` everywhere below.
- Never add a `Co-Authored-By:` trailer or a "Generated with" footer (global CLAUDE.md).
- Never skip hooks (`--no-verify`). If the husky / lint-staged pre-commit hook fails, fix the reported
  error (eslint, stylelint, prettier) and commit again.

## 1. Commit on dev

1. `git switch dev` if needed, then `git status --short` and `git diff HEAD --stat`.
2. Run the `verify-change` skill's checks for what changed (skip the slow ones CI covers), then
   read enough of the diff to describe it. Write a Conventional Commit (`feat:`, `fix:`, `refactor:`,
   `test(e2e-smoke):`…, scope when one area dominates): a subject line, then short bullets per change.
   One commit is fine; split only when the changes are clearly unrelated and split cleanly by file.
3. `git add -A && git commit -F - <<'EOF' ... EOF`. Don't commit secrets (`.env`, credentials).
4. After the hook ran, `git status` may list files as modified that differ only by line endings
   (prettier rewrote them with LF). Check with `git diff --ignore-cr-at-eol --stat`: when it is empty,
   `git checkout -- <files>`; otherwise commit the real changes.

## 2. Push and merge

1. `git push origin dev`.
2. `git fetch origin`. If `origin/main` is an ancestor of dev (`git merge-base --is-ancestor origin/main dev`),
   fast-forward: `git push origin dev:main`.
3. Otherwise main has commits dev lacks (usually `chore(release):` commits from the Release workflow):
   `git merge origin/main` into dev, push dev, then `git push origin dev:main`.

## 3. Watch the pipeline

Pushing to main starts:
- **Deploy to GCP** (`deploy.yml`): calls `ci.yml` (backend `mvn test`, frontend lint/Vitest/build,
  e2e smoke), then deploys backend (Cloud Run, native image, ~25 min) and frontend (Firebase).
- **Release backend** (`release.yml`, only when `backend/**` changed): pushes `chore(release):` commits
  and a tag to main.
- **CodeQL**.

```bash
GH="$(command -v gh || echo "/c/Program Files/GitHub CLI/gh.exe")"
"$GH" run list --branch main --limit 6            # find the run ids for the pushed sha
"$GH" run watch <id> --exit-status --interval 60   # run in background; you're notified when it ends
"$GH" run view <id> --log-failed | tail -200       # on failure
```

Run `gh run watch` with `run_in_background` (the deploy takes ~30 min), don't poll in a loop.

## 4. Fix until green

For each failure:
1. Read the failed log, reproduce locally when it's cheap (`cd backend && mvn test -Dtest=Class` with a JDK 25 `JAVA_HOME`,
   `cd frontend && npx ng test --watch=false --include=<spec>`, `npm run e2e:smoke`), and fix the root cause on dev.
   Follow the repo skills for the area you touch (spring-boot-development, angular-development…).
2. Commit (`fix(ci): ...` or a scoped `fix:`), push dev, then merge to main again as in step 2
   (main now carries the release commits, so this is usually a merge, not a fast-forward).
3. Watch the new run. Repeat until every workflow on the latest main sha is green.
4. A failure that is flaky or outside the code (GCP quota, expired secret, runner outage): rerun once
   with `"$GH" run rerun <id> --failed`; if it fails again, stop and report it to the user.

## 5. Bring dev back in line

The Release workflow pushes `chore(release):` commits to main and then merges them into dev itself
(`chore(release): sync backend vX into dev`, by github-actions[bot]). Wait for it to finish, then
`git fetch origin && git switch dev && git merge origin/dev` (merge `origin/main` too if main still has
commits dev lacks) and push dev if that created a commit.

## Report

End with: the commit(s) shipped, the fixes made (if any), and each workflow's final status with its run URL.
