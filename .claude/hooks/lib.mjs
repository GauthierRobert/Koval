// Shared helpers for the project's Claude Code hooks.
// Hooks read one JSON event on stdin and answer with JSON on stdout (exit 0).
// Plain stdout of PreToolUse/PostToolUse hooks only reaches the transcript, so every
// message meant for Claude goes through `hookSpecificOutput` or `decision`.
import { readFileSync, existsSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';

export const projectDir = resolve(process.env.CLAUDE_PROJECT_DIR ?? process.cwd());

export function readEvent() {
  try {
    return JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    return {};
  }
}

/** Repo-relative, forward-slash path of the file the tool touches ('' when none). */
export function targetPath(event) {
  const input = event.tool_input ?? {};
  const file = input.file_path ?? input.notebook_path ?? input.path ?? '';
  if (!file) return '';
  return relative(projectDir, resolve(projectDir, file)).split(sep).join('/');
}

export function readProjectFile(rel) {
  const abs = resolve(projectDir, rel);
  return existsSync(abs) ? readFileSync(abs, 'utf8') : null;
}

/** PreToolUse answer: 'allow' | 'deny' | 'ask', with the reason shown to Claude/the user. */
export function preToolDecision(decision, reason) {
  emit({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: decision,
      permissionDecisionReason: reason,
    },
  });
}

/** PostToolUse: context added for Claude after the tool ran (non-blocking). */
export function postToolContext(lines) {
  if (!lines.length) return;
  emit({
    hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: lines.join('\n') },
  });
}

/** PostToolUse: tell Claude the edit left the repo broken and must be fixed now. */
export function postToolBlock(reason) {
  emit({ decision: 'block', reason });
}

function emit(obj) {
  process.stdout.write(JSON.stringify(obj));
}

/** Run a hook body; any crash fails open (the edit is never blocked by a hook bug). */
export function failOpen(fn) {
  try {
    fn(readEvent());
  } catch (err) {
    process.stderr.write(`[hook] ${err?.message ?? err}\n`);
  }
  process.exit(0);
}
