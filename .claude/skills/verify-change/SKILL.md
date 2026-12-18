---
name: verify-change
description: Use before declaring a code change done, before committing, or when the user asks to "check", "verify" or "make sure CI passes". Maps the files changed on the branch to the exact checks CI runs for them (backend compile/tests, frontend type-check/lint/unit tests/smoke, i18n parity, skills lint, OpenAPI lint, native-image hints) and runs the fast ones, reporting each as passed, failed or skipped with the reason.
argument-hint: "[base ref, default origin/main]"
allowed-tools:
  - "Bash(git diff *)"
  - "Bash(git status *)"
  - "Bash(git merge-base *)"
  - "Bash(node ${CLAUDE_SKILL_DIR}/scripts/plan-checks.mjs *)"
---

# Verify a change

Changed files and the checks they need (computed when the skill starts):

!`node ${CLAUDE_SKILL_DIR}/scripts/plan-checks.mjs $ARGUMENTS`

## How to run the plan

1. Run every check marked **fast** above, from the repo root, in the order given. Independent checks
   (backend vs frontend) can run in parallel in one message.
2. Run **slow** checks only when the change is risky for them (new endpoint → backend integration
   tests of that area; new page or API call → `npm run e2e:smoke`), or when the user asks. Otherwise
   list them as "left to CI".
3. **Never** mark a check passed without running it. If a tool is missing (no Docker for Testcontainers,
   no `node_modules`), install what the project pins (`npm ci` in `frontend/`) or report it as blocked
   with the reason — don't silently skip.
4. On a failure: fix the root cause, re-run that check, then continue. Never weaken a test, skip it,
   or add `--no-verify`.
5. Finish with a table: check · result (passed / failed / blocked / left to CI) · note.

## Review gates the commands can't check

Read the diff once against these before reporting done:
- Client-supplied ids go through an access service (`TrainingAccessService`, `ScheduledWorkoutAccessService`, `McpAccessResolver`).
- No new code in disabled features (club gazette, internal chat assistant).
- Controllers changed → `openapi/` changed; new env var → CLAUDE.md + `deploy.yml`.
- New user-facing strings → both locale files.
- For a non-trivial diff, delegate an independent read to the `koval-reviewer` agent.
