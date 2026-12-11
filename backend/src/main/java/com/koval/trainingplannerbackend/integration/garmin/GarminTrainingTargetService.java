package com.koval.trainingplannerbackend.integration.garmin;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.config.exceptions.ExternalServiceException;
import com.koval.trainingplannerbackend.training.model.Training;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.HexFormat;
import java.util.Map;
import java.util.Optional;

/**
 * Pushes Koval planned workouts to the athlete's Garmin Connect account as workouts +
 * calendar schedule entries. Garmin's Training API is a two-step push: create the workout,
 * then schedule it on a date. We combine both ids and the date into one external ref formatted as
 * {@code "<workoutId>|<scheduleId>|<date>"} so the framework can update / delete cleanly.
 */
@Service
public class GarminTrainingTargetService {

    private static final Logger log = LoggerFactory.getLogger(GarminTrainingTargetService.class);
    private static final String REF_SEPARATOR = "|";

    private final GarminApiClient apiClient;
    private final GarminOAuthService oauthService;
    private final GarminWorkoutMapper mapper = new GarminWorkoutMapper();
    private final ObjectMapper objectMapper = new ObjectMapper();

    public GarminTrainingTargetService(GarminApiClient apiClient, GarminOAuthService oauthService) {
        this.apiClient = apiClient;
        this.oauthService = oauthService;
    }

    /**
     * Push a new workout + schedule to Garmin. Returns the combined external ref.
     *
     * <p>When scheduling fails, the workout just created is deleted before the error is thrown:
     * the retry starts from scratch instead of leaving one more copy in the athlete's library.
     */
    public Optional<String> pushTraining(User athlete, Training training, LocalDate scheduledDate) {
        String token = requireToken(athlete);
        Optional<String> workoutId = apiClient.createWorkout(token, mapper.map(training));
        if (workoutId.isEmpty()) return Optional.empty();

        Optional<String> scheduleId;
        try {
            scheduleId = apiClient.scheduleWorkout(token, workoutId.get(), scheduledDate);
        } catch (RuntimeException e) {
            apiClient.deleteWorkout(token, workoutId.get());
            throw e;
        }
        if (scheduleId.isEmpty()) {
            log.warn("Garmin scheduled workout {} without returning a schedule id", workoutId.get());
        }
        return Optional.of(new Ref(workoutId.get(), scheduleId.orElse(null), scheduledDate).format());
    }

    /**
     * Replaces the workout's content in place (its calendar entry follows, as it points at the
     * workout) and moves the calendar entry only when the date changed. Moving an entry whose id
     * is unknown is impossible: it is then left where it is rather than doubled.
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

        if (scheduledDate.equals(ref.date())) {
            return Optional.of(ref.format());
        }
        if (ref.scheduleId() == null) {
            if (ref.date() != null) {
                log.warn("Garmin workout {} moved to {} but its calendar entry id is unknown: left on {}",
                        ref.workoutId(), scheduledDate, ref.date());
            }
            return Optional.of(ref.format());
        }
        apiClient.unscheduleWorkout(token, ref.scheduleId());
        Optional<String> scheduleId = apiClient.scheduleWorkout(token, ref.workoutId(), scheduledDate);
        return Optional.of(new Ref(ref.workoutId(), scheduleId.orElse(null), scheduledDate).format());
    }

    /** Digest of what Garmin receives for this workout on this date (see {@code WorkoutSyncProvider#fingerprint}). */
    public String fingerprint(Training training, LocalDate scheduledDate) {
        try {
            String content = objectMapper.writeValueAsString(mapper.map(training)) + "|" + scheduledDate;
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(content.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (JsonProcessingException | NoSuchAlgorithmException e) {
            return null;
        }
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

    /** {@code "<workoutId>|<scheduleId>|<date>"}; older refs have no date. */
    private record Ref(String workoutId, String scheduleId, LocalDate date) {
        static Ref parse(String externalRef) {
            if (externalRef == null || externalRef.isBlank()) return null;
            String[] parts = externalRef.split("\\" + REF_SEPARATOR, -1);
            String workoutId = parts[0];
            String scheduleId = parts.length > 1 && !parts[1].isBlank() ? parts[1] : null;
            LocalDate date = parts.length > 2 && !parts[2].isBlank() ? parseDate(parts[2]) : null;
            return new Ref(workoutId, scheduleId, date);
        }

        private static LocalDate parseDate(String value) {
            try {
                return LocalDate.parse(value);
            } catch (DateTimeParseException e) {
                return null;
            }
        }

        String format() {
            return workoutId + REF_SEPARATOR + (scheduleId != null ? scheduleId : "")
                    + REF_SEPARATOR + (date != null ? date : "");
        }
    }
}
