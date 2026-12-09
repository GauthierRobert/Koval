package com.koval.trainingplannerbackend.integration.garmin;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.config.exceptions.ExternalServiceException;
import com.koval.trainingplannerbackend.training.model.Training;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.Map;
import java.util.Optional;

/**
 * Pushes Koval planned workouts to the athlete's Garmin Connect account as workouts +
 * calendar schedule entries. Garmin's Training API is a two-step push: create the workout,
 * then schedule it on a date. We combine both ids into one external ref formatted as
 * {@code "<workoutId>|<scheduleId>"} so the framework can update / delete cleanly.
 */
@Service
public class GarminTrainingTargetService {

    private static final Logger log = LoggerFactory.getLogger(GarminTrainingTargetService.class);
    private static final String REF_SEPARATOR = "|";

    private final GarminApiClient apiClient;
    private final GarminOAuthService oauthService;
    private final GarminWorkoutMapper mapper = new GarminWorkoutMapper();

    public GarminTrainingTargetService(GarminApiClient apiClient, GarminOAuthService oauthService) {
        this.apiClient = apiClient;
        this.oauthService = oauthService;
    }

    /** Push a new workout + schedule to Garmin. Returns the combined external ref. */
    public Optional<String> pushTraining(User athlete, Training training, LocalDate scheduledDate) {
        String token = requireToken(athlete);
        Optional<String> workoutId = apiClient.createWorkout(token, mapper.map(training));
        if (workoutId.isEmpty()) return Optional.empty();

        Optional<String> scheduleId = apiClient.scheduleWorkout(token, workoutId.get(), scheduledDate);
        return Optional.of(workoutId.get() + REF_SEPARATOR + scheduleId.orElse(""));
    }

    /**
     * Re-issue the workout payload and reschedule. Garmin schedule updates are not exposed,
     * so we unschedule + reschedule the existing workout.
     */
    public Optional<String> updateTraining(User athlete, Training training, LocalDate scheduledDate,
                                           String externalRef) {
        String token = requireToken(athlete);
        Ref ref = Ref.parse(externalRef);
        if (ref == null) return pushTraining(athlete, training, scheduledDate);

        // Only a workout Garmin no longer has is re-created. Any other failure is thrown and retried:
        // re-creating on a transient error would leave two copies on the athlete's calendar.
        if (!apiClient.updateWorkout(token, ref.workoutId(), mapper.map(training))) {
            log.info("Garmin workout {} is gone (deleted in Garmin Connect): recreating it", ref.workoutId());
            return pushTraining(athlete, training, scheduledDate);
        }

        if (ref.scheduleId() != null) {
            apiClient.unscheduleWorkout(token, ref.scheduleId());
        }
        Optional<String> scheduleId = apiClient.scheduleWorkout(token, ref.workoutId(), scheduledDate);
        return Optional.of(ref.workoutId() + REF_SEPARATOR + scheduleId.orElse(""));
    }

    /**
     * Puts the workout in the athlete's Garmin Connect workout library, without scheduling it.
     * Updates {@code existingWorkoutId} when Garmin still has it, otherwise creates a new one.
     * Returns the Garmin workout id; throws when Garmin refuses it.
     */
    public String saveToLibrary(User athlete, Training training, String existingWorkoutId) {
        String token = requireToken(athlete);
        Map<String, Object> payload = mapper.map(training);
        if (existingWorkoutId != null && apiClient.updateWorkout(token, existingWorkoutId, payload)) {
            return existingWorkoutId;
        }
        return apiClient.createWorkout(token, payload)
                .orElseThrow(() -> new ExternalServiceException("Garmin", "createWorkout returned no workout id"));
    }

    /** Delete the schedule entry and the workout. */
    public void deleteTraining(User athlete, String externalRef) {
        if (!GarminOAuthService.isConnected(athlete)) return;
        Ref ref = Ref.parse(externalRef);
        if (ref == null) return;
        String token = oauthService.ensureValidToken(athlete);
        if (ref.scheduleId() != null) {
            apiClient.unscheduleWorkout(token, ref.scheduleId());
        }
        apiClient.deleteWorkout(token, ref.workoutId());
    }

    private String requireToken(User athlete) {
        if (!GarminOAuthService.isConnected(athlete)) {
            throw new IllegalStateException("Athlete has not connected Garmin");
        }
        return oauthService.ensureValidToken(athlete);
    }

    private record Ref(String workoutId, String scheduleId) {
        static Ref parse(String externalRef) {
            if (externalRef == null || externalRef.isBlank()) return null;
            String[] parts = externalRef.split("\\" + REF_SEPARATOR, 2);
            String workoutId = parts[0];
            String scheduleId = parts.length > 1 && !parts[1].isBlank() ? parts[1] : null;
            return new Ref(workoutId, scheduleId);
        }
    }
}
