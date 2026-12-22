---
name: native-image-safety
description: Use when moving, renaming, deleting or adding Java classes in the backend that are reached by reflection (@Tool adapters, Jackson polymorphic types, records returned from MCP tools or read by Jackson/Mongo projections), or when editing config/NativeImageHints.java or files under META-INF/native-image/. The GraalVM native image (prod on Cloud Run) breaks at runtime when reflection metadata is stale; this skill is the audit that catches it first.
paths:
  - "backend/src/main/resources/META-INF/native-image/**"
  - "backend/src/main/java/com/koval/trainingplannerbackend/config/NativeImageHints.java"
  - "backend/Dockerfile"
---

# Native image safety

Prod runs a GraalVM native image (`backend/Dockerfile`, `mvn -Pnative native:compile`). Spring AOT
registers beans, `@Document` entities, repositories and controller DTOs by itself. What it cannot see
must be registered by hand, and a missing registration shows up only at runtime on Cloud Run
(`ClassNotFoundException`, empty JSON, an MCP tool missing its schema).

## Where reflection metadata lives

| File | Use it for |
|---|---|
| `config/NativeImageHints.java` (`RuntimeHintsRegistrar`) | **Preferred.** Type-safe `Foo.class` references, so a rename or move is a compile error. Tool services (`registerToolServiceHints`), records returned by MCP tools or Pub/Sub payloads (`registerSerializationHints`), package-private records by `TypeReference.of("…$Inner")`, resources. |
| `META-INF/native-image/com.example/training-planner-backend/reflect-config.json` | Legacy string list (~150 entries) plus third-party classes (jjwt, caffeine…). String FQNs go stale silently: never add app classes here; migrate them to `NativeImageHints` when you touch them. |
| `…/resource-config.json` | Resource globs (prompts, catalog JSON, i18n…) not covered by `registerResourceHints`. |

## What needs registration

- `@Tool` adapter classes (`mcp/Mcp*Tools`, and the disabled `ai/tools/*ToolService`) → tool-service list.
- Records **in another class** returned from tools or REST/MCP responses built by hand, Pub/Sub broker
  payloads, records read with Jackson from files or external APIs → serialization list.
  (Inner records of a registered tool class are covered by the tool-service loop.)
- `@JsonTypeInfo` / `@JsonSubTypes` bases and every subtype (`Training` → `CyclingTraining`…).
- Records used as `MongoTemplate` aggregation projection targets.
- Anything loaded by name (`Class.forName`) and resources read from the classpath.

Not needed: `@Service`/`@Component` beans, `@Document` entities, controller request/response records,
plain DTOs only used in compiled code paths.

## Workflow

**Moving / renaming / deleting a class**
1. `grep -rn "OldName" backend/src/main/resources/META-INF/native-image/ backend/src/main/java/com/koval/trainingplannerbackend/config/NativeImageHints.java`
2. In `NativeImageHints` the compiler catches it; in `reflect-config.json` update the `"name"` (or
   move the entry to `NativeImageHints`) or delete the object.
3. `python3 -m json.tool <reflect-config.json> > /dev/null` (the post-edit hook also checks it).

**Adding a class from the list above**: add it to the matching array in `NativeImageHints`, next to
entries of the same domain, with the same `MemberCategory` set as its neighbours.

**Wide refactor**: run the `reflect-config-auditor` agent for a stale/missing report.

## Verify

- Always: `cd backend && mvn -q -DskipTests compile` (catches `NativeImageHints` references).
- Real check: the **Native image check** workflow (`native-check.yml`) builds the Dockerfile builder
  stage on every PR to `main` touching `backend/**` (~20 min), or run it on demand
  (`gh workflow run native-check.yml --ref <branch>`). Locally: `docker build -f backend/Dockerfile --target builder .`
  (needs ~12 GB of memory incl. swap).
- `LAZY_INITIALIZATION` and other lazy flags are fixed at AOT build time; runtime env vars can't change them.

## Anti-patterns

| Don't | Do instead |
|---|---|
| Add an app class to `reflect-config.json` | Add `Foo.class` to `NativeImageHints` |
| Bulk `sed` FQN rewrite | Edit entry by entry, then validate the JSON |
| Register every DTO "just in case" | Only the categories above |
| Trust the JVM test run | Native check workflow before merging to `main` |
