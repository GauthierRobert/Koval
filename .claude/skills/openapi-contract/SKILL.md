---
name: openapi-contract
description: Use when editing Spring Boot REST controllers, request/response records they expose, or files under openapi/. Keeps the 21 hand-maintained per-domain OpenAPI specs in sync with the real endpoints — paths, methods, status codes, parameters and DTO fields — so the published contract never lies to the frontend or third-party clients.
paths:
  - "openapi/**"
  - "backend/src/main/java/**/*Controller.java"
---

# OpenAPI contract discipline

`openapi/` holds one hand-maintained spec per product domain. It is the published REST contract
(MCP tools are not in it). Specs are linted in CI by Redocly (`ci.yml`, advisory).

| Spec | Owning backend package |
|---|---|
| `analytics.yaml` | `training/analytics/` |
| `auth.yaml` | `auth/` (+ `oauth/` endpoints) |
| `ai.yaml` | `ai/` — internal chat **disabled**, don't extend; `plan/ai/` generation lives in `plans.yaml` |
| `clubs.yaml` | `club/` (gazette endpoints disabled) |
| `coach.yaml` | `coach/` (coach, groups, invites) |
| `schedule.yaml` | `coach/ScheduleController`, `CoachScheduleController` |
| `goals.yaml` | `goal/` |
| `groups.yaml` | `training/group/` |
| `notifications.yaml` | `notification/` |
| `pacing.yaml` | `pacing/` |
| `plans.yaml` | `plan/` (incl. `plan/notation/`, `plan/ai/`) |
| `races.yaml` | `race/` |
| `sessions.yaml` | `training/history/` |
| `trainings.yaml` | `training/` (incl. `training/notation/`) |
| `zones.yaml` | `training/zone/` |
| `wellness.yaml` | `wellness/` |
| `strava.yaml`, `garmin.yaml`, `suunto.yaml`, `coros.yaml`, `wahoo.yaml` | `integration/<provider>/` |

An endpoint with no matching spec (e.g. Polar, Nolio, Zwift, analytics sub-areas): add it to the
closest spec, or create `openapi/<domain>.yaml` following an existing file's layout.

## What counts as a contract change

New/removed endpoint; changed path, method or status code; added/removed/renamed/retyped field in a
request or response record; changed query/path parameter; new error response.
**Every one of them updates the spec in the same change.**

## Rules

1. Field names mirror the Java record components exactly (camelCase).
2. Nullability is honest: always-present fields are `required`; optional ones are not required
   (all specs are OpenAPI 3.1: `type: [string, 'null']`, not `nullable: true`).
3. Errors use the shared `ErrorResponse` shape (`status`, `error`, `code`, `message`, `path`,
   `timestamp`, optional `fieldErrors`). Document the statuses the service really throws: 400 validation,
   401 unauthenticated, 403 `ForbiddenOperationException`, 404, 429 with `Retry-After` for rate-limited routes.
4. Polymorphism mirrors Jackson: `oneOf` + `discriminator` (`sportType` for `Training`, see its
   `@JsonTypeInfo`; check the annotation for any other polymorphic type).
5. Units in every description: durations are seconds (`integer`, `minimum: 0`), power is % of FTP
   (`number`), timestamps `format: date-time` (UTC), dates `format: date`, ids are strings.
6. Enums: `type: string` + `enum` with the exact Java constant names.
7. Keep each spec self-contained; share a schema through `$ref` across files only when genuinely shared.
8. Examples must validate against their schema.

## Don't

- Add or change a controller endpoint and leave the spec untouched.
- Rename a field only in the spec; the record is the contract — rename both (and the frontend model).
- Drop a required response field silently (breaking change for clients).
- Reference a schema that doesn't exist.
- Put MCP tools in OpenAPI.

## Verify

```bash
npx --yes @redocly/cli@2 lint --format=summary openapi/<file>.yaml
```

Then read the controller and the spec stanza side by side for the endpoints you touched.
