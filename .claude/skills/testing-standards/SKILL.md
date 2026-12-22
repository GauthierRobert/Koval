---
name: testing-standards
description: Use when writing or modifying tests — backend JUnit unit/integration tests (BaseIntegrationTest, Testcontainers Mongo, MockAIConfig), Angular Vitest specs, Playwright e2e flows, or the e2e-smoke suite and its mock API. Enforces reuse of the existing harnesses, isolation, deterministic async, and choosing the cheapest test that proves the change.
paths:
  - "backend/src/test/**"
  - "frontend/src/**/*.spec.ts"
  - "frontend/e2e/**"
  - "frontend/e2e-smoke/**"
---

# Testing standards

Pick the **cheapest test that proves the behaviour**: pure unit test > Spring integration test >
browser test. Reuse the existing harnesses; never build a parallel one.

## Backend (JUnit 5, Spring Boot 4 test, Testcontainers)

### Unit tests (default)
Plain JUnit + Mockito, no Spring context. Class name ends in `Test`. Use them for calculators,
parsers, policies, mappers (`SessionLoadCalculator`, `WorkoutNotationParser`, `McpToolAnnotationsPolicy`…).

### Integration tests
Extend `BaseIntegrationTest` (`@SpringBootTest` MOCK web env, `@ActiveProfiles("test")`, imports
`TestcontainersConfig` + `MockAIConfig`, gives you `mockMvc` and auth helpers). Class name ends in
`IntegrationTest`.

```java
class GoalFlowIntegrationTest extends BaseIntegrationTest {

    @Test
    void createGoal_otherAthletesRace_returnsForbidden() throws Exception {
        String token = loginAthlete("athlete-" + UUID.randomUUID());   // also loginCoach / loginUser
        mockMvc.perform(post("/api/goals").header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON).content(json))
               .andExpect(status().isForbidden());
    }
}
```

Rules:
- Never declare another `@Testcontainers` / Mongo container or a bare `@SpringBootTest`: every new
  context configuration costs a full Spring start in CI.
- Replace beans with `@MockitoBean` (Spring Boot 4 removed `@MockBean`); keep the set of mocked beans
  stable across classes so the context cache is reused.
- No live HTTP (Strava, Garmin, Anthropic, Open-Meteo…): use `MockRestServiceServer` on the client's
  `RestTemplate`/`RestClient`, or mock the provider client bean. Anthropic is already stubbed by
  `MockAIConfig`; mock the service that wraps the `ChatClient`, not the client.
- Each test creates its own users/data with unique ids or cleans up in `@BeforeEach`; never depend
  on test order. `@DirtiesContext` only as a last resort.
- Async work: poll with a bounded wait loop or call the processor directly; never `Thread.sleep` a
  fixed time and hope.
- Every new endpoint gets: happy path, validation error, forbidden (another user / non-coach), not found.
- Method names describe the scenario: `behaviour_condition_expectedOutcome`.
- `@Disabled` only with a comment saying why and when it comes back.

### Guard-rail tests to keep green
`McpToolDescriptionsTest`, `McpOptionalParamsSchemaTest`, `NotationDocsTest`, `DefaultZonesSyncTest`,
`RaceCatalogImportTest`, `AopConfigIntegrationTest`. When one fails, fix the code or the docs it
guards; never weaken the test.

```bash
cd backend
mvn test -Dtest=GoalFlowIntegrationTest            # one class (Docker required)
mvn test -Dtest='GoalFlowIntegrationTest#create*'  # one method pattern
mvn -B -ntp -Pcoverage test                        # what CI runs
```

## Frontend unit tests (Vitest via `@angular/build:unit-test`)

- `*.spec.ts` next to the source; Vitest API (`describe`, `it`, `expect`, `vi.fn()`), never Jasmine.
- Pure logic first: utils, parsers, engines (`bluetooth-parsers.util.ts`, the game `engine/`) are tested
  without `TestBed`.
- Components/services: `TestBed` with standalone imports, `provideHttpClient()` +
  `provideHttpClientTesting()` and `HttpTestingController` for HTTP.
- Observables: assert emissions with `firstValueFrom(service.foo$)`, not `subject.value`.
  Signals: read them after `TestBed.tick()` / `fixture.whenStable()` (the app is zoneless).
- Time: `vi.useFakeTimers()` and advance explicitly.
- Home-trainer behaviour is tested against the virtual GATT peripherals in
  `services/virtual-trainer/`, never against hand-written Bluetooth mocks.

```bash
cd frontend
npx ng test --watch=false --include="src/app/services/foo*.spec.ts"
npx ng test --watch=false            # all
```

## Browser tests (Playwright)

| Suite | Where | Backend | Use for |
|---|---|---|---|
| e2e-smoke | `frontend/e2e-smoke/` | in-repo mock API (`mock-api/server.mjs`, `--empty` = new account) | every page at desktop + mobile: no console/API errors, no horizontal overflow, key flows — runs in CI |
| e2e | `frontend/e2e/` | `npm start` dev server, fixtures in `e2e/fixtures/` | longer user journeys |

- A page that starts calling a new endpoint needs a route in `mock-api/server.mjs`, or the smoke suite fails.
- Role/label selectors (`getByRole`, `getByLabel`), not CSS selectors tied to styling.
- Wait on UI state (`expect(locator).toBeVisible()`), never `page.waitForTimeout`.
- Run with `--trace off` unless debugging a failure.

```bash
cd frontend && npm run e2e:smoke -- --trace off
```

## Anti-patterns

| Don't | Do instead |
|---|---|
| New `@SpringBootTest` with its own config | Extend `BaseIntegrationTest` |
| Integration test for pure logic | Unit test |
| `@MockBean` | `@MockitoBean` |
| Live HTTP | `MockRestServiceServer` / mocked client bean / `page.route()` |
| `Thread.sleep`, `waitForTimeout` | Bounded polling, fake timers, web-first assertions |
| `it.only` / `fit` committed | Filter locally with `--include` / `-Dtest` |
| Snapshot of rendered HTML | Assert roles and text |
| Tests sharing data or order | Self-contained, idempotent tests |
