package com.koval.trainingplannerbackend.integration.sync;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.coach.ScheduleStatus;
import com.koval.trainingplannerbackend.coach.ScheduledWorkout;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutRepository;
import com.koval.trainingplannerbackend.integration.sync.events.TrainingContentChangedEvent;
import com.koval.trainingplannerbackend.integration.sync.events.WorkoutSyncCancelledEvent;
import com.koval.trainingplannerbackend.integration.sync.events.WorkoutSyncCreatedEvent;
import com.koval.trainingplannerbackend.integration.sync.events.WorkoutSyncEvent;
import com.koval.trainingplannerbackend.integration.sync.events.WorkoutSyncUpdatedEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Pushes the athlete's calendar to every connected provider (Garmin, Suunto, Nolio...).
 *
 * <p>Schedule mutations publish {@link WorkoutSyncEvent}s; this single async listener fans them out
 * to every {@link WorkoutSyncProvider} the athlete enabled. Adding an integration is one new
 * {@code @Component}, with no edit here or in the publishing services. The provider calls
 * themselves, and the bookkeeping on {@link WorkoutSyncRecord}, are in {@link WorkoutSyncExecutor}.
 *
 * <p>Besides schedule events it also reacts to:
 * <ul>
 *   <li>{@link TrainingContentChangedEvent}: upcoming copies of an edited training are refreshed;</li>
 *   <li>{@link #syncUpcomingAsync}: when an athlete switches auto-push on, the next
 *       {@value #UPCOMING_DAYS} days of their calendar are pushed at once.</li>
 * </ul>
 * Everything runs off the request thread: the user-facing mutation has already returned.
 */
@Component
public class WorkoutSyncDispatcher {

    private static final Logger log = LoggerFactory.getLogger(WorkoutSyncDispatcher.class);
    static final int UPCOMING_DAYS = 28;

    private final List<WorkoutSyncProvider> providers;
    private final WorkoutSyncRecordRepository recordRepository;
    private final WorkoutSyncPayloadResolver resolver;
    private final WorkoutSyncExecutor executor;
    private final UserRepository userRepository;
    private final ScheduledWorkoutRepository scheduledWorkoutRepository;

    public WorkoutSyncDispatcher(List<WorkoutSyncProvider> providers,
                                 WorkoutSyncRecordRepository recordRepository,
                                 WorkoutSyncPayloadResolver resolver,
                                 WorkoutSyncExecutor executor,
                                 UserRepository userRepository,
                                 ScheduledWorkoutRepository scheduledWorkoutRepository) {
        this.providers = providers;
        this.recordRepository = recordRepository;
        this.resolver = resolver;
        this.executor = executor;
        this.userRepository = userRepository;
        this.scheduledWorkoutRepository = scheduledWorkoutRepository;
    }

    @EventListener
    @Async
    public void onCreated(WorkoutSyncCreatedEvent event) {
        handleUpsert(event);
    }

    @EventListener
    @Async
    public void onUpdated(WorkoutSyncUpdatedEvent event) {
        handleUpsert(event);
    }

    @EventListener
    @Async
    public void onCancelled(WorkoutSyncCancelledEvent event) {
        // Most cancelled workouts were never pushed: look at the records before loading the user.
        List<WorkoutSyncRecord> records = recordRepository
                .findByAthleteIdAndSourceTypeAndSourceId(event.athleteId(), event.sourceType(), event.sourceId());
        if (records.isEmpty()) return;
        User athlete = userRepository.findById(event.athleteId()).orElse(null);
        if (athlete == null) return;
        for (WorkoutSyncRecord record : records) {
            if (record.getStatus() == WorkoutSyncStatus.DELETED) continue;
            providerById(record.getProviderId()).ifPresent(provider -> executor.delete(provider, athlete, record));
        }
    }

    /** Refreshes the pushed copies of an edited training on every upcoming scheduled date. */
    @EventListener
    @Async
    public void onTrainingChanged(TrainingContentChangedEvent event) {
        LocalDate today = LocalDate.now();
        for (ScheduledWorkout workout : scheduledWorkoutRepository.findUpcomingPendingByTrainingId(event.trainingId(), today)) {
            // Safety net: the query applies the same predicate.
            if (!isUpcomingPending(workout, today)) continue;
            boolean pushed = recordRepository.findByAthleteIdAndSourceTypeAndSourceId(workout.getAthleteId(),
                            WorkoutSyncSourceType.SCHEDULED_WORKOUT, workout.getId()).stream()
                    .anyMatch(r -> r.getStatus() != WorkoutSyncStatus.DELETED);
            if (pushed) {
                handleUpsert(new WorkoutSyncUpdatedEvent(workout.getAthleteId(),
                        WorkoutSyncSourceType.SCHEDULED_WORKOUT, workout.getId()));
            }
        }
    }

    /**
     * Pushes the athlete's next {@value #UPCOMING_DAYS} days of planned workouts to one provider,
     * skipping those already synced. Called when the athlete switches auto-push on.
     */
    @Async
    public void syncUpcomingAsync(String athleteId, String providerId) {
        try {
            syncUpcoming(athleteId, providerId);
        } catch (RuntimeException e) {
            log.warn("Backfill to {} failed for athlete {}: {}", providerId, athleteId, e.getMessage());
        }
    }

    int syncUpcoming(String athleteId, String providerId) {
        User athlete = userRepository.findById(athleteId).orElse(null);
        WorkoutSyncProvider provider = providerById(providerId).orElse(null);
        if (athlete == null || provider == null || !provider.isEnabled(athlete)) return 0;

        LocalDate today = LocalDate.now();
        int attempted = 0;
        int pushed = 0;
        for (ScheduledWorkout workout : scheduledWorkoutRepository
                .findByAthleteIdAndScheduledDateBetween(athleteId, today, today.plusDays(UPCOMING_DAYS))) {
            if (!isUpcomingPending(workout, today) || alreadySynced(athleteId, workout.getId(), providerId)) continue;
            Optional<WorkoutSyncPayload> payload = resolver.resolve(athleteId,
                    WorkoutSyncSourceType.SCHEDULED_WORKOUT, workout.getId());
            if (payload.isEmpty()) continue;
            WorkoutSyncRecord record = executor.upsert(provider, athlete, payload.get());
            if (record == null) continue;
            attempted++;
            if (record.getStatus() == WorkoutSyncStatus.SYNCED) pushed++;
        }
        log.info("Backfilled {}/{} upcoming workouts to {} for athlete {}", pushed, attempted, providerId, athleteId);
        return pushed;
    }

    private void handleUpsert(WorkoutSyncEvent event) {
        User athlete = userRepository.findById(event.athleteId()).orElse(null);
        if (athlete == null) return;
        List<WorkoutSyncProvider> targets = targetsFor(athlete, event);
        // Resolving reads the workout and its training: skip it when nothing would be pushed.
        if (targets.isEmpty()) return;

        Optional<WorkoutSyncPayload> payload = resolver.resolve(event.athleteId(), event.sourceType(), event.sourceId());
        if (payload.isEmpty()) {
            log.debug("No payload resolved for {}/{}: skipping push", event.sourceType(), event.sourceId());
            return;
        }
        for (WorkoutSyncProvider provider : targets) {
            executor.upsert(provider, athlete, payload.get());
        }
    }

    /**
     * Providers with auto-push on, plus connected providers that already hold a copy of this
     * workout (sent by hand with auto-push off): that copy follows edits and reschedules too.
     */
    private List<WorkoutSyncProvider> targetsFor(User athlete, WorkoutSyncEvent event) {
        Set<String> holdingCopy = recordRepository
                .findByAthleteIdAndSourceTypeAndSourceId(event.athleteId(), event.sourceType(), event.sourceId())
                .stream()
                .filter(r -> r.getStatus() != WorkoutSyncStatus.DELETED)
                .map(WorkoutSyncRecord::getProviderId)
                .collect(Collectors.toSet());
        return providers.stream()
                .filter(p -> p.isEnabled(athlete) || (holdingCopy.contains(p.providerId()) && p.isConnected(athlete)))
                .toList();
    }

    private boolean alreadySynced(String athleteId, String sourceId, String providerId) {
        return recordRepository.findByAthleteIdAndSourceTypeAndSourceIdAndProviderId(athleteId,
                        WorkoutSyncSourceType.SCHEDULED_WORKOUT, sourceId, providerId)
                .map(r -> r.getStatus() == WorkoutSyncStatus.SYNCED)
                .orElse(false);
    }

    private static boolean isUpcomingPending(ScheduledWorkout workout, LocalDate today) {
        return workout.getScheduledDate() != null
                && !workout.getScheduledDate().isBefore(today)
                && (workout.getStatus() == null || workout.getStatus() == ScheduleStatus.PENDING);
    }

    List<WorkoutSyncProvider> providers() {
        return providers;
    }

    Optional<WorkoutSyncProvider> providerById(String id) {
        return providers.stream().filter(p -> p.providerId().equals(id)).findFirst();
    }
}
