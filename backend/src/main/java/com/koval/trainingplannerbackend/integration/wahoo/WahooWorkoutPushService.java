package com.koval.trainingplannerbackend.integration.wahoo;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.config.exceptions.ExternalServiceException;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncPayload;
import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.model.WorkoutElement;
import com.koval.trainingplannerbackend.training.model.WorkoutElementFlattener;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.client.HttpClientErrorException;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

/**
 * Sends a Koval planned workout to the athlete's Wahoo account: the structured workout as a plan
 * ({@link WahooPlanBuilder}), then a workout on the planned day that references it. The ELEMNT
 * and Wahoo app show it once it is between today and 6 days ahead.
 *
 * <p>The sync record keeps {@code "<workoutId>:<planId>"}. Plans are uploaded under the external id
 * {@code koval-<sourceId>}, so a push whose record was lost reuses the same plan instead of
 * duplicating it. Wahoo deletes Koval's upcoming workouts and plans itself when the athlete
 * revokes access (app setting in the Wahoo portal).
 */
@Service
public class WahooWorkoutPushService {

    private static final Logger log = LoggerFactory.getLogger(WahooWorkoutPushService.class);
    static final String EXTERNAL_ID_PREFIX = "koval-";
    /** External id prefix of plans sent to the library (no date), keyed by training id. */
    static final String LIBRARY_PREFIX = "koval-lib-";
    static final String REF_SEPARATOR = ":";
    /** Planned workouts carry a date only: they are placed at this local time. */
    static final LocalTime PLANNED_TIME = LocalTime.of(8, 0);
    private static final int WORKOUT_TYPE_BIKING = 0;
    private static final int WORKOUT_TYPE_RUNNING = 1;
    private static final int DEFAULT_MINUTES = 60;

    private final WahooOAuthService oauthService;
    private final WahooPlanApiClient apiClient;
    private final ObjectMapper objectMapper;
    private final WahooPlanBuilder builder = new WahooPlanBuilder();

    public WahooWorkoutPushService(WahooOAuthService oauthService,
                                   WahooPlanApiClient apiClient,
                                   ObjectMapper objectMapper) {
        this.oauthService = oauthService;
        this.apiClient = apiClient;
        this.objectMapper = objectMapper;
    }

    /** Creates (or reuses) the plan and schedules a workout on it. Returns the sync ref. */
    public Optional<String> push(User athlete, WorkoutSyncPayload payload) {
        String token = oauthService.ensureValidToken(athlete);
        return Optional.of(create(athlete, payload, token));
    }

    /**
     * Rewrites the plan and moves/renames the workout. When Wahoo no longer has them (the athlete
     * deleted the workout there), they are created again.
     */
    public Optional<String> update(User athlete, WorkoutSyncPayload payload, String externalRef) {
        String token = oauthService.ensureValidToken(athlete);
        Ref ref = Ref.parse(externalRef);
        if (ref == null) return Optional.of(create(athlete, payload, token));
        try {
            apiClient.updatePlan(token, ref.planId(), planJson(athlete, payload));
            apiClient.updateWorkout(token, ref.workoutId(), workout(athlete, payload, ref.planId()));
            return Optional.of(externalRef);
        } catch (ExternalServiceException e) {
            if (!isNotFound(e)) throw e;
            log.info("Wahoo workout {} is gone, sending it again", ref.workoutId());
            apiClient.deleteWorkout(token, ref.workoutId());
            return Optional.of(create(athlete, payload, token));
        }
    }

    /** Removes the workout, then its plan. Already gone counts as success. */
    public void delete(User athlete, String externalRef) {
        Ref ref = Ref.parse(externalRef);
        if (ref == null || athlete.getWahooAccessToken() == null) return;
        String token = oauthService.ensureValidToken(athlete);
        apiClient.deleteWorkout(token, ref.workoutId());
        apiClient.deletePlan(token, ref.planId());
    }

    /**
     * Puts the workout in the athlete's Wahoo plan library, with no workout on a day: it shows in
     * the plans of the ELEMNT and Wahoo app. {@code existingPlanId} is updated when Wahoo still has
     * it; otherwise the plan uploaded under {@code koval-lib-<trainingId>} is reused or created.
     * Returns the plan id.
     */
    public String saveToLibrary(User athlete, Training training, String existingPlanId) {
        String token = oauthService.ensureValidToken(athlete);
        String planJson = planJson(athlete, training, training.getTitle());
        if (existingPlanId != null) {
            try {
                apiClient.updatePlan(token, existingPlanId, planJson);
                return existingPlanId;
            } catch (ExternalServiceException e) {
                if (!isNotFound(e)) throw e;
                log.info("Wahoo plan {} is gone, sending it again", existingPlanId);
            }
        }
        String externalId = LIBRARY_PREFIX + training.getId();
        return apiClient.findPlanId(token, externalId)
                .map(id -> {
                    apiClient.updatePlan(token, id, planJson);
                    return id;
                })
                .orElseGet(() -> apiClient.createPlan(token, externalId, planJson));
    }

    private String create(User athlete, WorkoutSyncPayload payload, String token) {
        String externalId = EXTERNAL_ID_PREFIX + payload.sourceId();
        String planJson = planJson(athlete, payload);
        String planId = apiClient.findPlanId(token, externalId)
                .map(id -> {
                    apiClient.updatePlan(token, id, planJson);
                    return id;
                })
                .orElseGet(() -> apiClient.createPlan(token, externalId, planJson));
        String workoutId = apiClient.createWorkout(token, workout(athlete, payload, planId));
        return workoutId + REF_SEPARATOR + planId;
    }

    private String planJson(User athlete, WorkoutSyncPayload payload) {
        return planJson(athlete, payload.training(), payload.title());
    }

    private String planJson(User athlete, Training training, String title) {
        try {
            return objectMapper.writeValueAsString(builder.build(training, title,
                    athlete.getFtp(), athlete.getFunctionalThresholdPace()));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Could not write the Wahoo plan file", e);
        }
    }

    private WahooPlanApiClient.ScheduledWorkout workout(User athlete, WorkoutSyncPayload payload, String planId) {
        Training training = payload.training();
        String name = payload.title() != null && !payload.title().isBlank() ? payload.title() : training.getTitle();
        int typeId = training.getSportType() == SportType.RUNNING ? WORKOUT_TYPE_RUNNING : WORKOUT_TYPE_BIKING;
        return new WahooPlanApiClient.ScheduledWorkout(name == null ? "Koval workout" : name,
                EXTERNAL_ID_PREFIX + payload.sourceId(), typeId,
                starts(payload.scheduledDate(), athlete.getTimeZone()), minutes(training), planId);
    }

    /** {@link #PLANNED_TIME} on {@code date} in the athlete's time zone (UTC when unknown). */
    static Instant starts(LocalDate date, String timeZone) {
        ZoneId zone = ZoneOffset.UTC;
        if (timeZone != null && !timeZone.isBlank()) {
            try {
                zone = ZoneId.of(timeZone);
            } catch (DateTimeException e) {
                // keep UTC
            }
        }
        return date.atTime(PLANNED_TIME).atZone(zone).toInstant();
    }

    /** Planned length in minutes: the stored estimate, else the sum of timed blocks. */
    static int minutes(Training training) {
        Integer estimate = training.getEstimatedDurationSeconds();
        int seconds = estimate != null && estimate > 0 ? estimate : timedSeconds(training.getBlocks());
        return seconds > 0 ? Math.max(1, Math.round(seconds / 60f)) : DEFAULT_MINUTES;
    }

    private static int timedSeconds(List<WorkoutElement> blocks) {
        if (blocks == null) return 0;
        return WorkoutElementFlattener.flatten(blocks).stream()
                .map(WorkoutElement::durationSeconds)
                .filter(d -> d != null && d > 0)
                .mapToInt(Integer::intValue)
                .sum();
    }

    private static boolean isNotFound(ExternalServiceException e) {
        return e.getCause() instanceof HttpClientErrorException http
                && (http.getStatusCode() == HttpStatus.NOT_FOUND || http.getStatusCode() == HttpStatus.GONE);
    }

    /** The sync record's {@code "<workoutId>:<planId>"}. */
    record Ref(String workoutId, String planId) {
        static Ref parse(String value) {
            if (value == null) return null;
            String[] parts = value.split(REF_SEPARATOR, 2);
            if (parts.length != 2 || parts[0].isBlank() || parts[1].isBlank()) return null;
            return new Ref(parts[0], parts[1]);
        }
    }
}
