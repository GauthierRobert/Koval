---
name: mcp-server-development
description: Use when writing or modifying the MCP server exposed to external Claude clients — tool adapters under backend/.../mcp/ (Mcp*Tools), McpServerConfig, tool annotations, the OAuth 2.1 authorization server under oauth/, or end-user skills that call MCP tools. Enforces self-contained tool descriptions, lean JSON summaries, caller-derived auth, and the registration checklist the tests enforce.
paths:
  - "backend/src/main/java/com/koval/trainingplannerbackend/mcp/**"
  - "backend/src/main/java/com/koval/trainingplannerbackend/oauth/**"
  - "backend/src/test/java/com/koval/trainingplannerbackend/mcp/**"
---

# MCP server development

The MCP server (`spring-ai-starter-mcp-server-webmvc`, STREAMABLE protocol at `/mcp/sse`) is how
Claude Desktop / Claude.ai reach Koval. It is **in scope**; the in-app chat (`ai/`, router agents,
`ai/tools/` adapters) is disabled and must not be extended (CLAUDE.md).

## Architecture

```
Claude client ──MCP──▶ /mcp/sse ─▶ JwtAuthenticationFilter (scope=mcp token, /mcp/** only)
                                  ─▶ McpServerConfig: List<SyncToolSpecification>
                                       each @Tool → SchemaCorrectingToolCallback ($defs hoisting)
                                                  → ObservedToolCallback (log + per-user rate limit)
                                                  → annotations from McpToolAnnotationsPolicy
                                  ─▶ Mcp{Domain}Tools (thin adapter) ─▶ business services ─▶ Mongo
```

17 adapters today (`McpTrainingTools`, `McpSchedulingTools`, `McpHistoryTools`, `McpCoachTools`,
`McpZoneTools`, `McpPlanTools`, `McpGoalTools`, `McpClubTools`, `McpRaceTools`, `McpProfileTools`,
`McpContextTools`, `McpEffectivenessTools`, `McpRunningTools`, `McpNotationTools`,
`McpIntegrationTools`, `McpWellnessTools`, `McpPacingTools`). Prefer adding a tool to the matching
adapter over creating a new one.

## Adapter rules

1. **Thin**: validate arguments, resolve the caller, delegate to the same business services the REST
   controllers use. Never query a repository, never copy logic from `ai/tools/`.
2. **Caller from the security context**: `SecurityUtils.getCurrentUserId()`. Tools that act on another
   athlete take an optional `athleteId` and resolve it through `McpAccessResolver.resolve(athleteId)`
   (coach ownership check). Never trust an id without that check.
3. **Lean JSON results**: inner `record` summaries with a static `from()` factory, enums as `String`,
   null-safe, no internal fields. Clients format the output; no markdown rendering.
4. **Argument errors** return a plain `"Error: ..."` string (existing convention); domain errors
   propagate as exceptions.
5. **No logging or rate limiting inside adapters** — `ObservedToolCallback` does both (never logs
   arguments or results).

## Descriptions are the API

External models see only the description and parameter schema, so each must stand alone:
- start with a verb, say what is returned (fields, units) and when to prefer another tool, by its exact
  registered name (`getAthleteContext`, `getZoneSystem`);
- explain domain terms on first use (TSS, CTL, CSS), state limits, defaults, formats
  (`YYYY-MM-DD`, seconds, % of FTP) and enum values;
- state role requirements ("coach only").

`McpToolDescriptionsTest` fails when a description is under 40 characters or names a tool/parameter
that doesn't exist. Notation grammar text comes from `NotationGrammar`; don't paraphrase it.

## Checklist for a new tool or adapter

- [ ] Verb prefix known to `McpToolAnnotationsPolicy` (read-only / destructive / idempotent / open-world);
      add a rule for a new verb.
- [ ] New adapter: constructor param + `toolObjects(...)` in `McpServerConfig`, entry in
      `config/NativeImageHints` tool services, and the adapter list in `McpOptionalParamsSchemaTest`.
- [ ] Optional parameters are nullable wrappers with documented defaults (`McpOptionalParamsSchemaTest`).
- [ ] Records returned from another package are registered for reflection (skill `native-image-safety`).
- [ ] Integration test extending `BaseIntegrationTest` covering a caller without access
      (see `McpRoleEnforcementIntegrationTest`, `McpSessionAccessIntegrationTest`).
- [ ] End-user skills under `skills/` that should use the tool reference its exact name;
      `node skills/lint-skills.mjs` checks it. Sync to the Koval-plugin repo is manual.

## OAuth 2.1 server (`oauth/`)

- PKCE S256 is mandatory; redirect URIs must pass `RedirectUriPolicy` (https, loopback http, native scheme).
- Clients register by DCR (`/oauth/register`, rate-limited per IP) or with a Client ID Metadata Document
  (`client_id` is an https URL; `ClientMetadataResolver` + SSRF-guarded `ClientMetadataDocumentFetcher`).
- Consent is completed by the frontend with the user JWT in a header (never in a URL); MCP tokens carry
  `scope=mcp` + `cid` and die when the client grant is deleted.
- Consent page origin: `OAUTH_FRONTEND_URL` (else derived from `OAUTH_ISSUER`).

## Verify

```bash
cd backend && mvn test -Dtest='Mcp*Test,ObservedToolCallbackTest'
node skills/lint-skills.mjs
```
