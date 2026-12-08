# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Disabled features (do NOT treat as important context)

The following areas are **disabled until further discussion**. Do not propose changes, refactors, or task scoping that depends on them, and do not include them when summarizing what the app does:

- **Club gazette** — hidden from the UI (no club tab; `/clubs/:id/gazette` falls back to sessions). The `club-gazette-tab/` components, `club-gazette.service.ts` and the backend `club/gazette/` package stay in place but are not reachable. Don't link to it, mention it in copy, or build on it.
- **Internal chat assistant** — the in-app AI chat (`/api/ai/chat`, `/api/ai/chat/stream`, the `ai/` backend package's chat surface, `chat-sse.service.ts`, AI streaming UI). The **MCP server (`mcp/`) is NOT disabled** — external Claude clients via `/mcp/sse` remain in scope. The router/specialist agents and `@Tool` adapters under `ai/tools/` are also out of scope while the internal chat is paused.

If a task touches these areas, pause and confirm with the user before proceeding.

## Project Overview

**Koval Training Planner AI** is a full-stack application for cycling/triathlon athletes and coaches. It combines multi-sport workout/plan/race/zone/club management and an MCP server that exposes these capabilities to external Claude clients. Cycling workouts can be ridden on a smart trainer from the browser (Web Bluetooth, ERG mode). (The AI-powered in-app chat exists in the codebase but is currently **disabled**; see "Disabled features" above.)

Monorepo layout:
- `backend/` — Spring Boot 4.2.0, Java 25, MongoDB, Spring AI 2.1.0 (Anthropic). Package root: `com.koval.trainingplannerbackend`.
- `frontend/` — Angular 22 (standalone components, lazy routes), TypeScript 6.0, RxJS, Vitest, Playwright. Node 24 (pinned via Volta in `frontend/package.json`). i18n uses `@ngx-translate` 18: import the standalone `TranslatePipe` (there is no `TranslateModule`), and `TranslateService.currentLang` is a signal (use `getCurrentLang()` for a plain value).
- `skills/` — End-user skill markdown bundles distributed alongside the MCP connector (NOT developer skills).
- `openapi/` — Per-domain OpenAPI specs (analytics, auth, ai, clubs, coach, coros, garmin, goals, groups, notifications, pacing, plans, races, schedule, sessions, strava, suunto, trainings, wahoo, zones).
- `docs/` — Design notes (club gazette plan, local GCS setup, `integrations-sync.md`: how each connected app syncs activities and planned workouts).
- `.claude/skills/` — Developer skills enforced when editing code in this repo (see "Required Skills" below).

## Required Skills

Editing code in this repo is governed by the skills in `.claude/skills/`. Invoke them when their scope matches:

- **`spring-boot-development`** — any Java backend code (controllers, services, repositories, models, DTOs, config). Enforces SOLID, feature-first packaging, constructor injection, record DTOs, centralized error handling, MongoDB best practices.
- **`angular-development`** — any frontend component/service/template. Enforces RxJS-first reactive patterns, `| async` in templates, file size limits, single responsibility.
- **`ui-ux-design`** — HTML/CSS for Angular. Enforces project's dark-first glassmorphism design language, spacing rhythm, accessibility.
- **`mcp-server-development`** — anything under `backend/.../mcp/` or new `@Tool` adapters. Enforces tool description quality, lean summaries, auth context, consistent patterns.

## Development Commands

### Local infra (docker-compose.yml)
Starts MongoDB (`27017`), RabbitMQ (`5672`/`15672`), Pub/Sub emulator (`8085`), and fake-gcs-server (`4443`):
```bash
docker compose up -d
```

### Backend
```bash
cd backend
mvn spring-boot:run                     # Run on :8080
mvn test                                # Unit + integration tests (Testcontainers Mongo — Docker required)
mvn test -Dtest=ClassName               # Single test class
mvn test -Dtest=ClassName#methodName    # Single test method
mvn -Pnative native:compile             # GraalVM native image (used by Dockerfile)
```

Tests run under the `test` Spring profile, which stubs Anthropic via `MockAIConfig` — no live API calls. Integration tests extend `BaseIntegrationTest` and pull config from `TestcontainersConfig`. Lombok is on the build path; ensure your IDE has the Lombok plugin.

### Frontend
```bash
cd frontend
npm start                               # ng serve on :4200 (runs prestart: scripts/set-env.js)
npm run build                           # Production build → dist/
npm test                                # Vitest (ng test)
npm run e2e                             # Playwright headless
npm run e2e:ui                          # Playwright UI mode
npm run e2e:smoke                       # UI smoke suite against the in-repo mock API (no backend/Docker)
```

`e2e-smoke/` runs the app against `e2e-smoke/mock-api/server.mjs` (fixture data, `--empty` for a brand-new account) and checks every page at desktop and mobile widths for console/API errors and horizontal overflow, plus key flows. When a page starts calling a new endpoint, add a route to the mock so the suite stays green. If the pre-installed Chromium differs from Playwright's pinned build, set `PW_CHROMIUM_PATH`.

`scripts/set-env.js` reads `frontend/.env` (Firebase keys — see `.env.template`) and writes `src/environments/environment.ts` before build/serve.

### Required environment variables (backend)
`ANTHROPIC_API_KEY`, `JWT_SECRET`, `MONGODB_URI`, `ALLOWED_ORIGINS`, `STRAVA_CLIENT_ID/SECRET/REDIRECT_URI`, `GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI`, `ADMIN_SECRET`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `FIREBASE_PROJECT_ID`. Optional: Strava webhook tokens, Garmin OAuth, GCP project for Pub/Sub.

`POLAR_WEBHOOK_SECRET` (the `signature_secret_key` Polar returns when the webhook is created) is required for Polar activity imports: without it the Polar webhook rejects every event except PING. In prod, create it in Secret Manager: `deploy.yml` mounts it automatically once it exists (optional secrets are resolved in the "Resolve Cloud Run secrets" step, so a missing one never fails the deploy). Google mobile login hands the app the JWT in `koval://auth/callback?token=` by default; set `AUTH_MOBILE_DEEP_LINK_MODE=code` once the app redeems `?code=` via `POST /api/auth/mobile/exchange`, so the JWT never travels in a URL. `TOKEN_ENCRYPTION_KEY` (base64 of 32 random bytes, `openssl rand -base64 32`) turns on AES-GCM encryption of stored third-party OAuth tokens (`auth/TokenCipher`); without it tokens stay plaintext. Existing plaintext tokens keep working and are encrypted on their next save. Losing the key forces users to reconnect providers. Create it in Secret Manager (mounted automatically like `POLAR_WEBHOOK_SECRET`, as is `SUUNTO_WEBHOOK_SECRET`, which Suunto imports require: without it the Suunto webhook rejects every notification, and the ids are read from the signed JSON body only). Nolio uses **API v2** (v1 is deprecated and shuts down on 30 June 2027): `NOLIO_CLIENT_ID`/`NOLIO_CLIENT_SECRET` must be the credentials of the v2 **partner app** (Nolio > Settings > MCP and API; v1 credentials get `403 wrong_api_version`), with the scopes `real:read planned:read planned:write planned:delete` enabled in the portal. `NOLIO_REDIRECT_URI` points at the frontend page `<frontend>/auth/nolio/callback`. The app's single webhook URL is `<backend>/api/integration/nolio/webhook`, subscribed to `real.training.*` and `planned.training.*`; its signing secret (`whsec_...`) goes in `NOLIO_WEBHOOK_SECRET` (optional secret, mounted automatically like `POLAR_WEBHOOK_SECRET`). Users linked through v1 show as disconnected and must reconnect once; their stored v1 ids are converted with `GET migration/ids/` on reconnect (`integration/nolio/NolioLegacyIdMigrationService`). `MONGO_TRANSACTIONS_ENABLED=true` makes `@Transactional` real (needs a replica set, e.g. Atlas; the docker-compose standalone Mongo does not support it). `OAUTH_FRONTEND_URL` sets the MCP consent page origin. Mongo indexes declared on `@Document` classes are created by `config/MongoIndexInitializer` in the background after startup, only when the declared index set changes (failures are logged, never fatal, and retried on the next start; disable with `MONGO_INDEX_INITIALIZER_ENABLED=false`).

Garmin uses the Connect Developer Program with **OAuth 2.0 PKCE** (`integration/garmin/`; OAuth 1.0a retires 31 Dec 2026). `GARMIN_CLIENT_ID`/`GARMIN_CLIENT_SECRET` are the portal app's client id/secret, `GARMIN_REDIRECT_URI` points at `<frontend>/auth/garmin/callback`. The PKCE verifier is derived from the signed state (`GarminPkce`), so nothing is stored between `/auth` and `/callback`. Activities arrive only by push (Starter tier): register `<backend>/api/integration/garmin/webhook?token=<GARMIN_WEBHOOK_TOKEN>` for the activities, activityFiles, deregistrations and userPermissionsChange feeds (Garmin does not sign pushes; the token is the guard, and without `GARMIN_WEBHOOK_TOKEN` every push is rejected). Links made with OAuth 1.0a (no refresh token) show as disconnected and must reconnect. COROS uses the **Partner API** (`integration/coros/`, credentials from api@coros.com): `COROS_CLIENT_ID`/`COROS_CLIENT_SECRET`, `COROS_REDIRECT_URI` = `<frontend>/auth/coros/callback`, webhook `<backend>/api/integration/coros/webhook` (authenticated by COROS's `client`/`secret` headers). Its endpoint paths and sport `mode` codes follow the partner docs and are configurable (`COROS_BASE_URL`); workout push to COROS is not implemented. Wahoo uses the **Cloud API** (`integration/wahoo/`, app registered and approved at developers.wahooligan.com with scopes `user_read workouts_read workouts_write plans_read plans_write offline_data`): `WAHOO_CLIENT_ID`/`WAHOO_CLIENT_SECRET`, `WAHOO_REDIRECT_URI` = `<frontend>/auth/wahoo/callback`, webhook `<backend>/api/integration/wahoo/webhook` with the portal's webhook token in `WAHOO_WEBHOOK_TOKEN` (Wahoo does not sign webhooks; without the token every webhook is rejected). Access tokens last 2 h and each refresh rotates both tokens; FIT files are only downloaded from `WAHOO_FIT_HOST_SUFFIXES` (default `wahooligan.com`). Wahoo only shares workouts recorded by its own devices/apps. Planned rides and runs are pushed by `WahooWorkoutSyncProvider` (auto-push switch) as a plan (`WahooPlanBuilder`, Wahoo plan.json 1.0.0) plus a workout on the day; the portal app deletes them itself when the athlete revokes access. All these secrets are optional in `deploy.yml`, mounted when they exist in Secret Manager.

## Architecture

### Backend — feature-first packages (`com.koval.trainingplannerbackend`)

Top-level packages map to product domains, not technical layers:

`ai/` — Spring AI integration with multi-agent routing. **[DISABLED — internal chat assistant is paused; see top of file.]**
  - `AIService`, `AIController` (`/api/ai/chat`, `/api/ai/chat/stream` SSE), `ChatHistory`, `CompactingChatMemory`, `ConversationSummarizer`, `AiRateLimiter`, `UserContextResolver`, `ToolEventEmitter`.
  - `agents/` — **Router/specialist pattern**: `RouterService` classifies user intent (training-creation, scheduling, analysis, coach-management, club-management, race-completion, planner, action) and delegates to a `SpecialistAgentService` instance per `AgentType`. System prompts live in `src/main/resources/prompts/*.md` (per agent + `common-rules.md`).
  - `tools/` — `@Tool` adapters organized by domain: `training/`, `coach/`, `history/`, `plan/`, `race/`, `club/`, `zone/`, `goal/`, `action/`, `scheduling/`. These are what the chat-side AI sees.
  - `config/` — `AIConfig` wires `ChatClient` with Anthropic Claude Sonnet 4.6, `MessageChatMemoryAdvisor`, prompt caching (`AnthropicCacheOptions`), retry/backoff.
  - `toon/`, `logger/`, `action/` — output formatting, call logging, action tracking.

`mcp/` — Same capabilities re-exposed to **external** Claude clients (Claude Desktop / Claude.ai) via `spring-ai-starter-mcp-server-webmvc` at `/mcp/sse` (STREAMABLE protocol). One adapter class per domain: `McpTrainingTools`, `McpSchedulingTools`, `McpCoachTools`, `McpClubTools`, `McpGoalTools`, `McpHistoryTools`, `McpPlanTools`, `McpProfileTools`, `McpRaceTools`, `McpZoneTools`, `McpContextTools` (`getAthleteContext`, self/coaching context), `McpEffectivenessTools`, `McpRunningTools`, `McpNotationTools`, `McpIntegrationTools` (`syncActivities` from a connected app: Strava, Garmin, Polar, Suunto, COROS, Wahoo, Zwift). All tools return JSON; clients format it. `McpServerConfig` registers them as `SyncToolSpecification`s: each tool is wrapped by `SchemaCorrectingToolCallback` (`$defs` hoisting) and `ObservedToolCallback` (one log line per call: tool, user id, outcome, latency, no payloads; per-user limit via `RequestRateLimiter`, `mcp.rate-limit.calls-per-minute`, default 120), and gets MCP annotations (`readOnlyHint`/`destructiveHint`/`idempotentHint`/`openWorldHint`) from its name's verb in `McpToolAnnotationsPolicy` (a new verb must be added there). `McpToolDescriptionsTest` fails when a description names a tool or parameter that does not exist.

`training/` — `Training` (polymorphic: `CyclingTraining`, `RunningTraining`, `SwimmingTraining`, `BrickTraining`), `WorkoutElement` (with `BlockType`: WARMUP / INTERVAL / STEADY / RAMP / FREE / COOLDOWN), `WorkoutElementFlattener`, `TrainingService`, `TrainingAccessService`, `TrainingController`. Sub-packages: `history/` (executed sessions, PMC, metrics), `metrics/` (TSS/IF/NP), `zone/` (zone systems per sport), `group/` (training groups), `received/` (Strava-imported sessions). `cycling/` (`RideProfile` per ride from its FIT: NP, VI, EF, Pw:HR decoupling, power/HR histograms, durability = best 5/20 min after 1000/2000/3000 kJ; computed in the background by `RideProfileBackfill`, triggered on `SessionCompletedEvent` by `CompletedRideFitListener` (which reads the FIT once for both the power curve and the ride profile) and for older rides on first read, reset when the FIT changes; `RideProfileService.load` reports `pendingRides`). `analytics/` (cross-session analytics, `openapi/analytics.yaml`): metric explorer (`/api/analytics/explorer/sessions`, whitelisted `ExplorerMetric`s per session, saved charts in `analytics_saved_charts`), three-zone intensity distribution by week (`/api/analytics/intensity-distribution`, power or HR, thresholds valid on each session date), monthly critical power / W′ and durability (`/api/analytics/power/critical-power`, `/durability`); ranges capped at 1100 days, rate-limited by `analytics-read`. Frontend: `/analytics/explorer` (not in the sidebar: linked from Form, Power and Running and the palette), the intensity card in the volume section of `/pmc`, period comparison and "Power over time" on `/analytics/power`.

`coach/` — Coach↔athlete relationships. `ScheduledWorkout`, `ScheduleService`, `CoachService`, `InviteCode`, `CoachGroupService`. Roles enforced by `coachGuard` on the frontend; on the backend, ownership/role checks live in services (`TrainingAccessService`, `coach/ScheduledWorkoutAccessService`, `CoachService.isCoachOfAthlete`) — method security (`@PreAuthorize`) is not used. Every endpoint that loads a resource by id must go through one of these checks.

`plan/` — Multi-week training plans (`TrainingPlan` → `PlanWeek` → `PlanDay`), with status (DRAFT/ACTIVE/PAUSED/COMPLETED), progress tracking (`PlanProgress`), analytics (`PlanAnalytics`/`PlanWeekAnalytics`), activation, cloning. `plan/ai/` is "Generate a plan with AI" (separate from the disabled internal chat): `POST /api/plans/ai/generate` sends the questionnaire answers (and the athlete's goal when one is picked, `goalId`, ownership-checked) in **one** Claude Opus 5.5 call (`AnthropicPlanTextGenerator`: official SDK client taken from Spring AI's `AnthropicChatModel`, streaming, effort medium, server-side refusal `fallbacks`, no prompt caching; 10 per user per day) and returns plan notation + explanation + preview; nothing is created until the athlete creates it from the plan-from-text dialog (`POST /api/plans/notation`, whose `goalId` sets `TrainingPlan.goalRaceId`). The system prompt is `prompts/koval-plan-prompt.md` (an exact copy of the frontend plan prompt, checked by `NotationDocsTest`) + `prompts/plan-generation.md` (one-shot rules: fit the answers, variety, rests after a repeat as %). Frontend: the Plans page "New plan" button opens `plan-create-chooser` (AI / manual / text); the AI route is the `plan-ai-wizard` questionnaire.

`club/` — Group features. Sub-packages: `feed/` (SSE-driven activity feed; broker abstracted over RabbitMQ vs GCP Pub/Sub via `CLUB_FEED_BROKER_TYPE`), `gazette/` (publish PDF newsletters), `session/` + `recurring/` (club workouts), `invite/`, `membership/`, `stats/`, `activity/`.

`race/` — `Race`, `RaceService`, `WebSearchRaceService` (search public races), `RaceCompletionService`, `DistanceCategory`. Races carry start coordinates (`latitude`/`longitude`) for the catalog map (`GET /api/races/map`, light `RaceMapPin`s of every upcoming located race, cached): set by the AI completion, or geocoded from location + country by `RaceGeocoder` (Open-Meteo, `RACE_GEOCODING_ENABLED`; `RaceGeocodeBackfill` places older races). `RaceCatalogImport` (a `StartupTask`) upserts the curated catalog `resources/races/catalog.json` (Belgian running/cycling/triathlon events + major European races) by `catalogKey` (each entry cites at least two independent web `sources`, enforced by `RaceCatalogImportTest`; no coordinates in the file, towns are geocoded at import), re-running only when the file changes and never overwriting a community race of the same title (it only fills its missing fields); disable with `RACE_CATALOG_IMPORT_ENABLED=false`. `goal/` — `RaceGoal` linking races to plans.

`auth/` — Strava + Google OAuth, `User`/`UserRole` (ATHLETE/COACH), `JwtAuthenticationFilter`, `AccountLinkingService`, `CguConstants`, `SecurityUtils`.

`pacing/` — GPX parsing (`pacing/gpx/`) and pacing strategy DTOs.

`integration/`, `media/` (GCS uploads + Thumbnailator), `notification/` (Firebase push + in-app), `oauth/` (third-party OAuth client management), `chat/` (real-time DM/club chat with SSE), `skills/` (server-side end-user-skill packaging), `maintenance/`, `config/` (audit, exception handlers).

### Backend cross-cutting

- **Prompt caching**: `AnthropicCacheOptions` caches system prompts, tool definitions, and conversation history. ~90% input-token savings on multi-turn chats.
- **Chat memory**: persisted via `spring-ai-starter-model-chat-memory-repository-mongodb` with TTL (`CHAT_MEMORY_TTL_SECONDS`, default 90 days) + `CompactingChatMemory` for summarization on long conversations.
- **Cold start (Cloud Run)**: one instance is kept warm from 08:00 to 22:00 (Europe/Brussels) and the service may scale to zero at night: Cloud Scheduler jobs `backend-warm-day`/`backend-scale-night` (europe-west1, as `koval-run-scaler`) set the service-level `scaling.minInstanceCount` to 1/0, while deploy pins the revision minimum to 0 (`--min-instances=0`) so it never overrides them. Night requests, deploys and scale-out still start instances on a user's request, so nothing slow runs on the startup path. Idempotent startup work (index creation, backfills, data migrations) implements `config/startup/StartupTask` and is run by `StartupTaskRunner` in a background thread a few seconds after the app is ready, once across instances (marker in `startup_tasks`; bump the task `id()` to run it again) — never use `ApplicationRunner`/`@PostConstruct`/`ApplicationReadyEvent` for DB or network work. Clients that call Google APIs on creation (Pub/Sub subscription, publisher) are created lazily or after ready. `config/MongoConnectionWarmer` opens the Mongo pool minimum (`MONGO_POOL_MIN_SIZE`, default 4) in parallel with context startup; `STARTUP_REPORT_ENABLED=true` logs the slowest startup steps (`config/startup/StartupReport`). The prod profile sets `spring.main.lazy-initialization=true` (`LAZY_INITIALIZATION`): beans are created on first use (`config/startup/LazyInitializationTuning` also makes the Spring Data repositories lazy, which Spring Data registers eagerly), and beans with `@Scheduled`/`@RabbitListener` methods are created a few seconds after ready by `config/startup/DeferredBeanInitializer` — a bean that must do something at startup needs an `ApplicationReadyEvent` listener, not constructor side effects. A bean nobody injects but whose creation wires something else must be kept eager with a `LazyInitializationExcludeFilter` (e.g. `McpSyncServer` in `McpServerConfig`: left lazy, every MCP `initialize` fails with "SessionFactory not configured"); the native image fixes lazy flags at AOT build time, so `LAZY_INITIALIZATION=false` at runtime has no effect there. AOP matching runs for every bean the context creates, so keep it to app classes: caching is declared in `CacheConfig`, `@Async` in `AsyncConfig` and `@Scheduled` in `config/SchedulingConfig` (no `@EnableCaching`/`@EnableAsync`/`@EnableScheduling`; all three only look at `com.koval.trainingplannerbackend` classes) and aspect pointcuts start with `within(com.koval.trainingplannerbackend..*)`. `config/AopConfig` limits `@Aspect` discovery to beans named `*Aspect` (e.g. `auditLogAspect`), so an aspect bean with another name is silently ignored (`AopConfigIntegrationTest` catches it). The Spring AI MCP annotation scanner is off (tools are `ToolCallbackProvider`s). `config/MongoMappingContextWarmer` builds the Mongo mapping metadata after startup, so code that lists `mappingContext.getPersistentEntities()` must first register the `MongoManagedTypes` (see `MongoIndexInitializer`). The image starts with `-Xmx256m -Xmn128m` (the mapped executable is ~200 MB of the 512Mi limit; live heap ~60 MB) and deploy uses `--cpu-boost` and the gen2 execution environment. The frontend's `index.html` loads `backend-wake.js` (generated by `scripts/set-env.js` with the API URL) to GET `/actuator/health` before the Angular bundles load, so the cold start overlaps the app download. Micrometer's metrics/observation auto-configuration is excluded from the actuator starter in `pom.xml` (nothing exposes or scrapes metrics; to add some, drop the exclusion and add a registry), and unused gRPC xDS / Cloud Monitoring libraries are excluded from the GCP clients in `pom.xml` to keep the native image small; re-add them only with DirectPath or the gRPC storage transport.
- **Native image**: GraalVM native build via `mvn -Pnative native:compile`. Reflection config at `backend/src/main/resources/META-INF/native-image/...` — keep in sync when moving classes between packages.
- **Brokers**: `application-prod.yml` switches the club feed broker to GCP Pub/Sub via `CLUB_FEED_BROKER_TYPE=pubsub`. Local dev uses RabbitMQ (autoconfigured-out by default — `RabbitAutoConfiguration` is excluded in `application.yml`). Real-time chat fans out across instances the same way (`chat/ChatBrokerPublisher`, `chat/broker/`): `CHAT_BROKER_TYPE` (defaults to `CLUB_FEED_BROKER_TYPE`, else in-process), forced to `pubsub` in `application-prod.yml`; the topic `CHAT_PUBSUB_TOPIC` (default `chat-events`) must exist in prod, each instance creates its own expiring `chat-<id>` subscription after ready.
- **Inbound webhooks** (`integration/webhook/`): every provider webhook is persisted in `inbound_webhook_events` (unique dedupe key) before answering 200, processed async with a lease, retried with back-off by a `ScheduledJobLock` job, DEAD after 8 attempts, purged by TTL. Activities from any provider go through `integration/activity/ActivityImporter`, which merges cross-provider duplicates (`CrossProviderDeduplicationService`). Details in `docs/integrations-sync.md`.
- **Rate limiting & logging**: `config/RequestRateLimiter` (public API `check(bucket, key, max, window)`) stores counters in memory or, with `RATE_LIMIT_STORE=mongo` (prod default), in `rate_limit_counters` shared across instances. Path-based limits (token/exchange, OAuth callbacks, uploads, notation import) are declared in `config/ratelimit/RateLimitRules`; 429 carries `Retry-After`. `RequestContextMdcFilter`/`UserMdcFilter` put requestId/traceId/userId in the MDC; prod logs are GCP structured JSON (`LOG_FORMAT` overrides). Frontend security headers and the (Report-Only) CSP live in `firebase.json`.
- **Auth**: JWT (`JWT_EXPIRATION`, default 30 days) minted only by `auth/JwtService` after a provider OAuth callback. `JwtAuthenticationFilter` checks the token's `tv` claim against `User.tokenVersion` (bump it via `POST /api/auth/logout-all` to revoke every token) and takes the role from the database (`AuthPrincipalService`, 30s cache), never from the token. MCP access tokens carry `scope=mcp` + the OAuth client id: they only work on `/mcp/**` and die when the client is deleted. `SecurityUtils.currentUserId()` is the canonical way to get the caller.
- **Connected apps storage**: every third-party connection (Strava, Garmin, Polar, Suunto, COROS, Wahoo, Zwift, Nolio) lives in `User.connectedAccounts` (`Map<IntegrationProvider, ConnectedAccount>`, stored as `connectedAccounts.STRAVA.externalId` etc., unique sparse index per provider id). Provider code keeps using the named accessors (`getStravaAccessToken()`, `setGarminUserId()`…) from `auth/ProviderAccountAccessors`, which read/write that map; `user.disconnect(provider)` drops an entry. Tokens are sealed by `TokenCipher` inside `ConnectedAccount`. Documents still holding the old flat fields (`stravaId`, `garminAccessToken`…) are moved by the `ConnectedAccountsMigration` startup task (`connected-accounts-v1`), which then drops the old unique indexes; they are not read before that (no read fallback), so a user saved in the few seconds between deploy and migration must reconnect. Disconnect is uniform: `DELETE /api/integration/{provider}` (`integration/IntegrationDisconnectService`); `DELETE /api/auth/link/{strava,polar,suunto,zwift,nolio-write}` are deprecated aliases.
- **Account linking**: sign-in never attaches to another account by an unverified email. Google reconciliation requires Google's `verified_email` and an existing account whose `emailVerified` is true; Strava/Polar/Suunto never reconcile by email (users link providers from settings).
- **MCP OAuth server** (`oauth/`): PKCE (S256) is mandatory; redirect URIs must pass `RedirectUriPolicy` (https, loopback http, or native-app scheme — never `javascript:`/`data:`); `/oauth/register` is rate-limited per IP. Clients register either by DCR (`/oauth/register`, `client_secret_post`) or with a **Client ID Metadata Document** (MCP 2025-11-25: `client_id` is an https URL, public client, no secret): `ClientMetadataResolver` validates the document (cached 10 min), `ClientMetadataDocumentFetcher` fetches it with SSRF guards (public IPs only, no redirects, 5 KB, 5 s). On consent the user gets a grant record in `oauth_clients` (`metadataUrl` set, `clientId` = `cimd-<uuid>`, carried as the token's `cid`), so it shows in connected apps and deleting it revokes the tokens. Set `OAUTH_FRONTEND_URL` to the consent page origin (else derived from `OAUTH_ISSUER`).
- **Authorization helpers**: when a `trainingId` comes from a client, load it with `TrainingAccessService.loadReadable/loadWritable`, never the repository. Never put an authorization check inside a `@Cacheable` method whose key omits the caller. Use `config/RequestRateLimiter` for expensive/abusable endpoints and `config/ScheduledJobLock` so `@Scheduled` jobs run once across instances.

### Frontend — `frontend/src/app/`

```
components/
├─ pages/        # Route components (lazy-loaded). One folder per top-level page.
├─ layout/       # app-nav (app shell: sidebar, mobile tab bar, ⌘K palette), settings, sidebar (training list), training-history
└─ shared/       # Reusable UI: modals, charts, cards, koval-image, leaflet, skeletons
services/        # ~50 services — feature services + utility services + cache layers
guards/          # authGuard, coachGuard
interceptors/    # JWT, error, etc.
models/          # TS interfaces shared across services
utils/           # training math, parsers
```

App shell: `components/layout/app-nav/` renders the collapsible left sidebar on desktop and a header + bottom tab bar (sidebar as drawer) on mobile, plus the ⌘K/Ctrl+K command palette. **All destinations are declared once in `app-nav/nav-config.ts`** (`NAV_ITEMS`, `ACCOUNT_ITEMS`, `PALETTE_ITEMS` for palette-only pages, `MOBILE_TAB_IDS`; the Ride tab falls back to Workouts without Web Bluetooth) — add new pages there, not in templates. Shell state (collapsed sidebar, folded groups, drawer, palette) lives in `services/shell-ui.service.ts`. Pages that need full height use `var(--app-content-height)`, never `calc(100vh - …)`.

Dialogs: every modal renders through `components/shared/modal-shell/` (`<app-modal-shell>`): centred card on desktop, swipe-to-close bottom sheet (or `mobile="fullscreen"`) on phones, back button / Escape / scroll lock / focus handled by `ModalStackService`. Content helpers live in `styles/_modal.scss`; confirmations use `ConfirmDialogService.ask()`, never `window.confirm()`.

Routing (`app.routes.ts`): all routes are `loadComponent: () => import(...)` (lazy) and gated by `authGuard` (and `coachGuard` for coach/AI-chat areas). Note path renaming: `/dashboard`, `/trainings`, `/trainings/new`, `/trainings/:id/edit`, `/active-session`, `/history`, `/calendar`, `/coach`, `/zones`, `/chat`, `/clubs`, `/plans`, `/races`, `/goals`, `/pmc` (Form + volume and intensity), `/analytics/power` (curve + records), `/analytics/running`, `/thresholds` (reference values + zones), `/pacing`, `/onboarding`, `/oauth-clients`, `/auth/callback`. Legacy `/builder` redirects to `/trainings/new`; `/analytics/power-curve` and `/analytics/records` redirect to `/analytics/power`, `/physiology` and `/analytics/reference-values` to `/thresholds`, `/analytics/volume` to `/pmc#volume`.

State management: RxJS `BehaviorSubject` exposed as `observable$` from services. **Always use `| async` in templates — never manually subscribe to set component properties** (enforced by `angular-development` skill). SSE consumers exist for chat (`chat-sse.service.ts`), club feed (`club-feed-sse.service.ts`), and AI streaming.

API failures: there are no mock data fallbacks. When the backend is unreachable, requests fail through `error.interceptor.ts` and surface via `ErrorToastService`; lists render empty rather than serving fake data.

PWA: Angular service worker (`ngsw-config.json`) + custom `custom-sw.js` for push notifications via Firebase. `pwa-install.service.ts` handles install prompts.

### Home trainer (Web Bluetooth API)

Entry points: "Ride on trainer" on a cycling workout (`workout-visualization`) and "Start training" on a pending cycling workout (`workout-detail-modal`). Both call `WorkoutExecutionService.startWorkout`, which opens the device manager when nothing is paired. Protocol notes, the brand matrix and what Garmin needs are in `docs/home-trainer.md`.

All under `frontend/src/app/services/`, pure logic unit-tested:
- `bluetooth.service.ts` — pairs one device per role (`trainer`, `heartRate`, `powerMeter`, `cadence` CSC), exposes `metrics$`, `devices$`, `ergState$`, simulation mode, and ERG (`setTargetPower`). The trainer chooser accepts FTMS **or** the Tacx FE-C-over-BLE service (older Tacx units); FTMS wins when both exist. Opened via the Devices button in the live dashboard (`device-manager` overlay).
- `bluetooth-connection.ts` — one paired sensor: protocol selection, notifications + auto-reconnect with back-off after link drops.
- `erg-driver.ts` — `ErgDriver` keeps the trainer in line with the wanted target (one command in flight, sent only on change, re-sent after reconnect or FTMS "control permission lost", back-off on failure) and `LowCadenceGuard` releases the load below 45 rpm for 3 s (ERG death spiral) until the rider spins above 65 rpm.
- `tacx-fec.util.ts` — ANT+ FE-C pages over BLE (page 16/25 data, page 49 target power, page 51 track resistance) and `FecController`.
- `bluetooth-parsers.util.ts` — spec-compliant decoders (Indoor Bike Data, HR, Cycling Power, CSC) with bounds checks; cadence/speed from cumulative revolutions.
- `ftms-control.util.ts` — FTMS control point (request control, target power, flat simulation, reset), serialized and awaiting each indication.
- `sensor-fusion.util.ts` — merges sources by priority (power meter > trainer, chest strap > trainer HR) and zeroes stale data after 3 s. `LiveMetrics.speed` is km/h; summaries, the backend and FIT use m/s.
- `workout-execution.service.ts` + `workout-recording.ts` + `workout-session.util.ts` — wall-clock 1 Hz recording (catches up when background tabs throttle timers, auto-pauses after a suspend), ERG targets from the athlete FTP, block summaries, auto-save on finish with retry, screen wake lock, and crash recovery from a `localStorage` checkpoint (`workout-recovery.util.ts`).
- `fit-export.service.ts` — FIT activity with per-sample timestamps (pauses = elapsed > timer time); uploaded after save so the backend recomputes metrics.
- `virtual-trainer/` — byte-level virtual GATT peripherals (`VirtualSmartTrainer` with FTMS and/or Tacx FE-C, `VirtualHeartRateStrap`, `VirtualBluetooth` as `navigator.bluetooth`) with a rider/road physics model. They enforce browser rules (allowed services, CCCD before control-point writes, one GATT op at a time). Used by the in-app "Simulate" switch (lazy chunk), by `bluetooth.service.spec.ts` / `home-trainer-ride.integration.spec.ts`, and injected into the browser by `e2e-smoke/home-trainer.spec.ts`. Test new trainer behaviour against them, not hand-written mocks.

### MCP server vs end-user skills

Two separate "skills" concepts, do not confuse them:

- `.claude/skills/*/SKILL.md` — **developer skills** for Claude Code editing this repo. Required reading before touching the matching code area.
- `skills/koval-athlete/` and `skills/koval-coach/` — **end-user skills** distributed to Claude Desktop/Claude.ai users alongside the MCP connector. Two role-scoped bundles. Each has a `SKILL.md` router and a `resources/` folder containing per-workflow playbooks (analyze ride, form check, plan week, prep race, create/find workout, zone setup, onboarding profile for athletes; weekly review, athlete deep-dive, create/assign workout, build plan, club sessions for coaches). Build artifacts via `node skills/package-skills.mjs` → `skills/dist/koval-athlete.zip` and `skills/dist/koval-coach.zip`. The MCP connector itself is the Spring server at `/mcp/sse`.

### Claude Code plugin

The Claude Code plugin distribution lives in a separate repository ([`GauthierRobert/Koval-plugin`](https://github.com/GauthierRobert/Koval-plugin)) and is maintained independently. Users install it via `/plugin install koval-training@koval-plugin`. Root `skills/` here remains the canonical source — sync changes into the plugin repo manually.

### Data model conventions

- Power targets are `% of FTP` (athlete-stored). RAMP blocks use `powerStartPercent` + `powerEndPercent`; all other block types use `powerTargetPercent`.
- Durations are **seconds**.
- Sport types: `CYCLING`, `RUNNING`, `SWIMMING`, `BRICK` (multi-discipline). Polymorphic `Training` deserialization keyed on `sport`.
- Thresholds (FTP, paces, CSS, `lthr`, `maxHr`, `restingHr`) live on `User`; every change is appended to `threshold_history` (`auth/threshold/`) and session metrics use the values valid on the session date. Session load (`SessionLoadCalculator`) falls back power → pace → hrTSS (LTHR) → TRIMP → RPE and records `tssSource`; the frontend displays the stored backend TSS/IF (`storedSessionLoad`), never recomputes it.
- Scheduled workouts: PENDING / COMPLETED / SKIPPED / MISSED (`coach/MissedWorkoutJob` nightly); athletes leave `WorkoutFeedback` (feeling, RPE, comment) on them. Daily wellness entries (HRV, resting HR, sleep, subjective scores) live in `wellness/`.
- Zones are stored per-athlete per-sport in `ZoneSystem`s (default plus custom). **Koval's built-in zones live only in `training/zone/ZoneUtils`** (cycling Coggan 7 zones % FTP, running 5 zones and swimming 5 zones in % of threshold-pace / CSS *speed* — higher % = faster —, Friel HR zones); the frontend copy `services/default-zones.json` (read through `default-zones.ts`) and the skill tables `skills/koval-*/resources/default-zones.md` are checked against it by `DefaultZonesSyncTest`, and MCP clients get them in `getAthleteContext.defaultZones`. One boundary rule everywhere: a value belongs to the **last zone whose `low` it reaches** (`ZoneUtils.zoneIndex`, frontend `zoneIndex`); a `high` of 200+ is open-ended, and zone systems must list zones with increasing `low`. A block targeting a zone by label (`zoneTarget`, notation `Z2`) gets the zone's `target` % (`Zone.targetPercent()`, never the raw middle of a 0-based range). A sport has two independent defaults: one power/pace system (workout targets resolve against it, never against a heart-rate system) and one heart-rate system (session analysis). `ZoneClassificationService` maps measured power/HR/pace to zone labels.
- **Workout notation** (text such as `15min W - 3x(10min 95%) r2min - 10min C`) has a single parser, in the backend: `training/notation/` (`WorkoutNotationParser`, batch format `BatchNotationParser`, REST `/api/trainings/notation/*`) and `plan/notation/` (multi-week plan text, `/api/plans/notation`). The builder text editor, the import dialog (`components/shared/notation-import-modal/`) and the MCP tools (`McpNotationTools`: `previewNotation`, `importTrainingsFromNotation`, `createPlanFromNotation`) all call it. Watts/paces are converted to % with the athlete thresholds; a `W`/`C` without target uses the sport's default (`ZoneUtils.warmupPercent`/`cooldownPercent`). Heart-rate targets are not supported by design: workout targets are % of FTP / pace / CSS (ERG, TSS and the FIT depend on it), and heart-rate zones only analyse completed sessions.
- The notation is documented for users in `frontend/public/prompts/koval-*-prompt.md` (the "Copy AI prompt" button) and copied verbatim into the end-user skills `skills/koval-workout-text/` and `skills/koval-plan-text/`. When the grammar changes, update `NotationGrammar` (MCP descriptions), both prompts and their skill copies: `NotationDocsTest` fails if the copies differ or an example (```koval-workouts / ```koval-plan fences) stops parsing.

## Deployment

GitHub Actions (`.github/workflows/deploy.yml`) on push to `main`, gated on the test suites in `ci.yml` (called as a reusable workflow; nothing deploys if tests fail):
- Backend → Cloud Run via Artifact Registry (`europe-west1`), profile `prod`, secrets injected from Google Secret Manager.
- Frontend → Firebase Hosting (`frontend/dist/training-planner-frontend/browser`).

`backend/Dockerfile` builds a GraalVM native image. `cloudbuild.yaml` is an alternative GCB recipe.

## Conventions

- **Java**: feature-first packaging (do NOT split by `controllers/`/`services/`/`models/`); constructor injection (no `@Autowired` on fields); records for DTOs; authorization via the access services above (never trust a client-supplied id without an ownership check); centralized exception handling under `config/exceptions/`.
- **Frontend**: standalone components only (no NgModules); Vitest, not Jasmine; Prettier 100-col + single quotes; `| async` everywhere; service observables end with `$`.
- **Tools**: every `@Tool` (Spring AI) and `@McpTool` adapter must have a clear, action-oriented description — these are read by Claude at runtime. See `mcp-server-development` skill.
- **Reflection config**: when moving classes between packages, update `backend/src/main/resources/META-INF/native-image/.../reflect-config.json` or the native build will break.
- **Prompts**: system prompts live in `backend/src/main/resources/prompts/*.md` and are loaded by `SpecialistAgentService`. Edit there, not in code.
