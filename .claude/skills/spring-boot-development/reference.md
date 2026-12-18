# Spring Boot reference: patterns and examples

Loaded on demand from `SKILL.md`. Examples follow the real classes in the repo.

## Layer responsibilities

| Class type | Responsible for | Not responsible for |
|---|---|---|
| Controller | HTTP mapping, validation, caller id, response DTO | Business logic, repository access, catching exceptions |
| Service | Business rules, orchestration, authorization checks | HTTP concerns |
| Repository | Data access, custom queries | Business rules |
| Document | Data shape, indexes | Calls to other services |
| DTO (record) | Transfer shape, `from()` mapping | Behaviour, side effects |
| Config | Bean wiring, property binding | Business logic |

## Controller

```java
@RestController
@RequestMapping("/api/trainings")
public class TrainingController {

    private final TrainingService trainingService;

    public TrainingController(TrainingService trainingService) {
        this.trainingService = trainingService;
    }

    @PostMapping
    public ResponseEntity<TrainingResponse> create(@Valid @RequestBody CreateTrainingRequest request) {
        String userId = SecurityUtils.getCurrentUserId();
        Training created = trainingService.create(request, userId);
        return ResponseEntity.status(HttpStatus.CREATED).body(TrainingResponse.from(created));
    }

    @GetMapping("/{id}")
    public TrainingResponse getById(@PathVariable String id) {
        return TrainingResponse.from(trainingService.getReadable(SecurityUtils.getCurrentUserId(), id));
    }
}
```

## Service with access check

```java
@Service
public class TrainingService {

    private final TrainingAccessService access;
    private final TrainingRepository repository;

    public TrainingService(TrainingAccessService access, TrainingRepository repository) {
        this.access = access;
        this.repository = repository;
    }

    public Training getReadable(String userId, String trainingId) {
        return access.loadReadable(userId, trainingId);   // throws 404/403 itself
    }

    public Training rename(String userId, String trainingId, String title) {
        if (title == null || title.isBlank()) {
            throw new ValidationException("Title is required", "TITLE_REQUIRED");
        }
        Training training = access.loadWritable(userId, trainingId);
        training.setTitle(title.strip());
        return repository.save(training);
    }
}
```

## Records

```java
public record CreateGroupRequest(@NotBlank String name, String description) {}

public record AthleteResponse(String id, String displayName, Integer ftp, List<String> groups) {
    public static AthleteResponse from(User user, List<String> groups) {
        return new AthleteResponse(user.getId(), user.getDisplayName(), user.getFtp(), groups);
    }
}
```

## Startup task

```java
@Component
class RaceGeocodeBackfill implements StartupTask {
    @Override public String id() { return "race-geocode-v2"; }  // bump to run again
    @Override public boolean run() { /* idempotent, batched; false = retry next start */ return true; }
}
```

## Scheduled job

```java
@Scheduled(cron = "0 15 3 * * *", zone = "Europe/Brussels")
void markMissed() {
    jobLock.runExclusively("missed-workouts", Duration.ofMinutes(10), missedWorkoutService::markMissed);
}
```

## SOLID in this codebase

- **Single responsibility**: split large services by consumer (`TrainingService` CRUD,
  `TrainingMetricsService`, `TrainingAccessService`).
- **Open/closed**: new providers or strategies plug in behind an interface
  (`WorkoutSyncProvider` per integration, `ChatBrokerPublisher` per broker) instead of a growing `switch`.
- **Dependency inversion**: interfaces only where implementations vary (brokers, providers, rate-limit
  stores). One implementation and no second in sight: no interface.

## Naming

| Component | Pattern | Example |
|---|---|---|
| Controller | `{Domain}Controller` | `TrainingController` |
| Service | `{Domain}Service`, `{Domain}{Concern}Service` | `TrainingMetricsService` |
| Repository | `{Domain}Repository`, `{Domain}CustomRepository` | `ChatMessageCustomRepository` |
| Request / response | `{Action}{Domain}Request`, `{Domain}Response` | `CreateGroupRequest` |
| Exception | `{Reason}Exception` | `ResourceNotFoundException` |
| Config | `{Feature}Config` | `SchedulingConfig` |
| Startup task | `{What}Backfill`, `{What}Migration`, `{What}Import` | `ConnectedAccountsMigration` |

## Anti-patterns

| Don't | Do instead |
|---|---|
| `@Autowired` field injection | Constructor injection, `final` fields |
| `repository.findById(trainingId)` with a client id | `TrainingAccessService.loadReadable/loadWritable` |
| Return a `@Document` from a controller | Map to a response record |
| `throw new RuntimeException(msg)` | Domain exception with a code |
| `@PostConstruct` that reads Mongo | `StartupTask` |
| `@EnableCaching` on a new config | Declare the cache in `CacheConfig` |
| `@Scheduled` without `ScheduledJobLock` | Wrap the body in `runExclusively` |
| Layer-first packages | Feature-first packages |
| Hardcoded secret in YAML | `${ENV_VAR:default}` |
