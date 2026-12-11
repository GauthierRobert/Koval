package com.koval.trainingplannerbackend.integration.sync;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.coach.ScheduleStatus;
import com.koval.trainingplannerbackend.coach.ScheduledWorkout;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutAccessService;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

/**
 * Sends one scheduled workout to one connected provider on the athlete's request, typically when
 * that provider's auto-push is off. The push goes through {@link WorkoutSyncExecutor} and leaves a
 * {@link WorkoutSyncRecord}, so the copy then follows edits, reschedules and deletion like an
 * automatic one ({@link WorkoutSyncDispatcher}).
 *
 * <p>Only the athlete may do it: the workout lands on their devices with their provider tokens.
 */
@Service
public class ManualWorkoutSyncService {

    private final WorkoutSyncDispatcher dispatcher;
    private final WorkoutSyncPayloadResolver resolver;
    private final WorkoutSyncExecutor executor;
    private final WorkoutSyncRecordRepository recordRepository;
    private final ScheduledWorkoutAccessService accessService;
    private final UserRepository userRepository;

    public ManualWorkoutSyncService(WorkoutSyncDispatcher dispatcher,
                                    WorkoutSyncPayloadResolver resolver,
                                    WorkoutSyncExecutor executor,
                                    WorkoutSyncRecordRepository recordRepository,
                                    ScheduledWorkoutAccessService accessService,
                                    UserRepository userRepository) {
        this.dispatcher = dispatcher;
        this.resolver = resolver;
        this.executor = executor;
        this.recordRepository = recordRepository;
        this.accessService = accessService;
        this.userRepository = userRepository;
    }

    /** The athlete's connected providers, with this workout's status on each. */
    public List<WorkoutSyncTargetResponse> targets(String callerId, String scheduledWorkoutId) {
        requireOwnWorkout(callerId, scheduledWorkoutId);
        User athlete = loadAthlete(callerId);
        Optional<WorkoutSyncPayload> payload = resolver.resolve(callerId,
                WorkoutSyncSourceType.SCHEDULED_WORKOUT, scheduledWorkoutId);
        return dispatcher.providers().stream()
                .filter(provider -> provider.isConnected(athlete))
                .map(provider -> WorkoutSyncTargetResponse.of(provider, provider.isEnabled(athlete),
                        payload.map(provider::handles).orElse(false),
                        findRecord(callerId, scheduledWorkoutId, provider.providerId())))
                .toList();
    }

    /** Pushes (or refreshes) the workout on the provider now and returns the outcome. */
    public WorkoutSyncTargetResponse send(String callerId, String scheduledWorkoutId, String providerId) {
        ScheduledWorkout workout = requireOwnWorkout(callerId, scheduledWorkoutId);
        if (!isUpcomingPending(workout)) {
            throw new ValidationException("Only an upcoming planned workout can be sent", "WORKOUT_NOT_UPCOMING");
        }
        WorkoutSyncProvider provider = dispatcher.providerById(providerId)
                .orElseThrow(() -> new ResourceNotFoundException("Sync provider", providerId));
        User athlete = loadAthlete(callerId);
        if (!provider.isConnected(athlete)) {
            throw new ValidationException("This account is not connected", "PROVIDER_NOT_CONNECTED");
        }
        WorkoutSyncPayload payload = resolver.resolve(callerId, WorkoutSyncSourceType.SCHEDULED_WORKOUT,
                        scheduledWorkoutId)
                .orElseThrow(() -> new ValidationException("This workout has no training that can be sent",
                        "WORKOUT_NOT_SENDABLE"));
        if (!provider.handles(payload)) {
            throw new ValidationException("This app does not accept this kind of workout", "PROVIDER_UNSUPPORTED");
        }
        WorkoutSyncRecord record = executor.upsert(provider, athlete, payload, true);
        return WorkoutSyncTargetResponse.of(provider, provider.isEnabled(athlete), true, record);
    }

    private ScheduledWorkout requireOwnWorkout(String callerId, String scheduledWorkoutId) {
        ScheduledWorkout workout = accessService.requireAccessible(callerId, scheduledWorkoutId);
        if (!callerId.equals(workout.getAthleteId())) {
            throw new ForbiddenOperationException("Only the athlete can send a workout to their apps",
                    "NOT_WORKOUT_ATHLETE");
        }
        return workout;
    }

    private User loadAthlete(String athleteId) {
        return userRepository.findById(athleteId)
                .orElseThrow(() -> new ResourceNotFoundException("User", athleteId));
    }

    private WorkoutSyncRecord findRecord(String athleteId, String sourceId, String providerId) {
        return recordRepository.findByAthleteIdAndSourceTypeAndSourceIdAndProviderId(athleteId,
                WorkoutSyncSourceType.SCHEDULED_WORKOUT, sourceId, providerId).orElse(null);
    }

    private static boolean isUpcomingPending(ScheduledWorkout workout) {
        return workout.getScheduledDate() != null
                && !workout.getScheduledDate().isBefore(LocalDate.now())
                && (workout.getStatus() == null || workout.getStatus() == ScheduleStatus.PENDING);
    }
}
