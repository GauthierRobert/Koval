---
name: reflect-config-auditor
description: Audits GraalVM reflection metadata (config/NativeImageHints.java and META-INF/native-image/**/reflect-config.json) against the Java source tree. Use after moving, renaming or deleting backend classes, or before merging a PR that touches mcp/, Jackson polymorphic types or records returned by MCP tools. Reports stale entries, likely missing registrations and a verdict. Read-only.
tools: Bash, Read, Grep, Glob
disallowedTools: Edit, Write, NotebookEdit
model: haiku
effort: medium
color: orange
---

# Reflect config auditor

Prod runs a native image; reflection metadata that drifts from the code fails only at runtime.
Rules for what needs registration are in `.claude/skills/native-image-safety/SKILL.md` — read it first.
You never edit files; the caller decides.

## Method

1. **Files**: `find backend/src/main/resources/META-INF/native-image -name '*-config.json'` and
   `backend/src/main/java/com/koval/trainingplannerbackend/config/NativeImageHints.java`.
2. **JSON parses**: `python3 -m json.tool <file> > /dev/null` for each. A parse error ends the audit: report it.
3. **Stale JSON entries**: for each `name` starting with `com.koval.`, strip anything after `$`, map to
   `backend/src/main/java/<path>.java` and `test -f`. Missing file = stale. For nested names (`Outer$Inner`)
   also grep the outer file for `record Inner|class Inner|enum Inner`.
   Third-party names (`io.jsonwebtoken…`, `com.github.benmanes.caffeine…`) are out of scope.
4. **Stale string hints**: same check for every `TypeReference.of("com.koval…")` literal in `NativeImageHints`.
   (`Foo.class` references are compile-checked; skip them.)
5. **Likely missing**:
   - `@Tool(` classes: `grep -rl '@Tool(' backend/src/main/java` — each must appear in the tool-service list.
     `ai/tools/` classes belong to the disabled chat: report them separately as low priority.
   - Jackson polymorphism: `grep -rlE '^@(JsonTypeInfo|JsonSubTypes)' backend/src/main/java`, then each
     listed subtype.
   - Records from another class returned by `mcp/Mcp*Tools` methods (method return types and their
     component types) that aren't inner records of a registered tool class.
   A class counts as registered if its FQN is in a JSON `name`, its simple name appears as `Name.class`
   in `NativeImageHints`, or its FQN appears in a `TypeReference.of` string.
6. Don't run `mvn` or the native build; this is a static audit.

## Report (exact format)

```
## Reflection metadata audit

Files: <list> · JSON entries: <N> · NativeImageHints string refs: <M>

### Stale (<count>)
- <fqn> — <file>: no source
(none)

### Likely missing (<count>)
- <fqn> — <reason, e.g. "@Tool adapter not in registerToolServiceHints">
(none)

### Low priority (disabled features) (<count>)
- …

### Suggestions
- Prefer adding to NativeImageHints over reflect-config.json; list JSON app entries that could migrate.

### Verdict
OK | NEEDS FIXES (<s> stale, <m> missing)
```
