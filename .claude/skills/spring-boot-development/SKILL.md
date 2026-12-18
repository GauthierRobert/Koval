---
name: spring-boot-development
description: Use when writing or modifying Java backend code in backend/ (controllers, services, repositories, Mongo documents, DTOs, configuration, scheduled jobs, startup tasks). Enforces feature-first packaging, constructor injection, record DTOs, service-level authorization, centralized error handling, and the Cloud Run cold-start and native-image rules.
paths:
  - "backend/src/main/java/**"
  - "backend/src/main/resources/application*.yml"
  - "backend/pom.xml"
---

# Spring Boot backend standards

Spring Boot 4.2, Java 25, MongoDB, Spring AI 2.1. Package root `com.koval.trainingplannerbackend`.
CLAUDE.md is the source of truth for architecture; this skill holds the coding rules.
For the full pattern catalogue with examples, read [reference.md](reference.md).

## Non-negotiables

1. **Feature-first packages.** Code goes in the domain package (`training/`, `coach/`, `plan/`, `club/`,
   `race/`, `goal/`, `auth/`, `integration/<provider>/`, `wellness/`…). Never create `controllers/`,
   `services/`, `repositories/` packages. A `dto/` sub-package only once a domain has 3+ DTOs.
2. **Constructor injection** with `final` fields. No field `@Autowired`, no setter injection.
   Six or more constructor parameters means the class does too much: split it.
3. **Records for DTOs**, with a static `from(...)` factory for entity → response mapping and Jakarta
   validation on request records (`@Valid @RequestBody`). Never return a `@Document` from a controller.
4. **Thin controllers.** Controller = HTTP mapping, validation, `SecurityUtils.getCurrentUserId()`,
   one service call, DTO mapping. No repository calls, no business logic, no `try/catch`.
5. **Authorization lives in services**, because MCP tools call the same services:
   - load a client-supplied `trainingId` with `TrainingAccessService.loadReadable/loadWritable`,
     never with the repository;
   - scheduled workouts go through `coach/ScheduledWorkoutAccessService`; coach↔athlete checks use
     `CoachService.isCoachOfAthlete`;
   - every endpoint that loads a resource by id passes one of these checks. `@PreAuthorize` is not used;
   - never put an authorization check inside a `@Cacheable` method whose key omits the caller.
6. **Errors**: throw the domain exceptions in `config/exceptions/` and let `GlobalExceptionHandler`
   build the `ErrorResponse`. Constructors put the message first and the code second:
   `new ValidationException("Ramp needs start and end power", "INVALID_RAMP")`,
   `new ResourceNotFoundException("Training", id)`, `new ForbiddenOperationException(msg, code)`,
   `new RateLimitException(msg, retryAfter)`, `new ExternalServiceException("Strava", msg, cause)`.
   Never throw a bare `RuntimeException`; never swallow an exception silently.
7. **Secrets and config** come from environment variables (`${ENV_VAR:default}`); optional secrets
   must keep the app bootable when absent (see `deploy.yml` "Resolve Cloud Run secrets").

## Platform rules that bite (Cloud Run + native image)

- **No DB or network work on the startup path.** Idempotent startup work (backfills, migrations,
  imports) implements `config/startup/StartupTask`; bump its `id()` to re-run. Never use
  `ApplicationRunner`, `@PostConstruct` or `ApplicationReadyEvent` for it.
- **Prod is lazy** (`spring.main.lazy-initialization=true`). A bean that must act at startup needs an
  `ApplicationReadyEvent` listener (for in-memory wiring only), not constructor side effects. A bean
  nobody injects but whose creation wires something must be kept eager with a
  `LazyInitializationExcludeFilter` (see `McpServerConfig`).
- **AOP stays on app classes.** Caching goes in `CacheConfig`, `@Async` in `AsyncConfig`, scheduling in
  `config/SchedulingConfig`; no `@EnableCaching/@EnableAsync/@EnableScheduling`. Aspect beans must be
  named `*Aspect` and pointcuts start with `within(com.koval.trainingplannerbackend..*)`.
- **Scheduled jobs** run once across instances through `ScheduledJobLock.runExclusively(name, lease, job)`.
- **Expensive or abusable endpoints** call `RequestRateLimiter.check(bucket, key, max, window)`;
  path-based limits are declared in `config/ratelimit/RateLimitRules`.
- **Reflection**: moving, renaming or adding `@Tool` adapters, Jackson polymorphic types or records
  read by Jackson/Mongo projections needs the `native-image-safety` skill.

## MongoDB

- `@Document` on root entities, `@Id String id`, `@Indexed` on queried fields. Indexes are created by
  `MongoIndexInitializer` after startup; don't create them by hand.
- Embed tightly coupled sub-objects (`WorkoutElement` in `Training`); reference loosely coupled ones by id.
- Derived queries or `@Query` in repositories; `MongoTemplate` only for aggregations/bulk updates, kept in a
  `*CustomRepository`. Paginate list endpoints that can grow (`Pageable`).
- Store instants in UTC (`Instant`). Durations are seconds, power is % of FTP (CLAUDE.md "Data model").
- `@Transactional` is real only with `MONGO_TRANSACTIONS_ENABLED=true` (replica set). Write code that stays
  correct without it: idempotent writes, unique indexes, compare-and-set updates.

## Size limits

Service > 400 lines, controller > 300 lines or ~10 endpoints, document > 200 lines, config > 150 lines:
split by concern (CRUD / metrics / access / enrichment) before adding more.

## Before you finish

- `cd backend && mvn -q -DskipTests compile`, then the tests for the area you touched
  (`mvn test -Dtest=FooServiceTest`); see the `testing-standards` skill.
- A controller change also updates its spec in `openapi/` (skill `openapi-contract`).
- A new env var is documented in CLAUDE.md and, if secret, handled as optional in `deploy.yml`.
