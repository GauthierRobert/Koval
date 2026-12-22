# `.claude/` — the Koval software factory for Claude Code

Committed, shared configuration that makes Claude Code follow this repo's rules on its own.
CLAUDE.md (repo root) is the architecture reference; this folder turns it into enforceable behaviour.

```
.claude/
├── settings.json          shared permissions + hooks (personal ones: settings.local.json, git-ignored)
├── hooks/                 Node scripts, no dependencies, fail open
│   ├── lib.mjs            stdin/JSON helpers
│   ├── guard-edits.mjs    PreToolUse: deny secrets/generated files, ask before touching disabled features
│   └── post-edit-checks.mjs PostToolUse: i18n JSON + parity, reflect-config JSON, native-image hints,
│                          MCP registration, OpenAPI drift and notation-copy reminders
├── skills/                developer skills, auto-loaded by `paths` globs
│   ├── spring-boot-development/   (+ reference.md, loaded on demand)
│   ├── angular-development/  ui-ux-design/  i18n-keys/
│   ├── mcp-server-development/  openapi-contract/  native-image-safety/
│   ├── testing-standards/
│   ├── verify-change/     maps changed files → CI checks (scripts/plan-checks.mjs)
│   └── ship-main/         /ship-main: dev → main → green pipeline (user-invoked only)
└── agents/
    ├── koval-explorer.md          read-only locator (haiku)
    ├── koval-reviewer.md          independent diff review against repo invariants (sonnet)
    └── reflect-config-auditor.md  native-image metadata audit (haiku)
```

## The loop

1. **Understand**: `koval-explorer` to find code; the matching skill loads when files are opened or edited.
2. **Change**: hooks catch broken locale JSON at once and remind about the contracts a file is part of.
3. **Verify**: `verify-change` runs the checks CI would run for exactly the files changed.
4. **Review**: `koval-reviewer` reads the diff without the author's context.
5. **Ship**: `/ship-main` commits, merges, watches CI and fixes it until green.

## Maintaining it

- A rule that a tool can check belongs in a hook, test or lint rule, not only in prose.
- Skills stay short (< ~300 lines); move long examples to a sibling file linked from `SKILL.md`.
- Facts drift: when the code changes a convention (framework version, class name, file path), update the
  skill in the same PR. `verify-change` lists `.claude/` edits; hooks are syntax-checked there.
- Hooks must stay fast (< 1 s), dependency-free, and exit 0 on internal errors.
- Test a hook by hand: `echo '{"tool_input":{"file_path":"frontend/.env"}}' | CLAUDE_PROJECT_DIR=$PWD node .claude/hooks/guard-edits.mjs`
- Disabled features are listed in CLAUDE.md *and* in `hooks/guard-edits.mjs`; change both together.
