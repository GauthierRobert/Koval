package com.koval.trainingplannerbackend.integration.nolio.write;

import com.fasterxml.jackson.databind.JsonNode;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.integration.nolio.NolioSportCatalog;
import com.koval.trainingplannerbackend.training.TrainingRepository;
import com.koval.trainingplannerbackend.training.model.Training;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Map;

/**
 * Writes Koval workouts to the athlete's Nolio calendar as API v2 planned trainings
 * ({@code planned/trainings/}). Two callers:
 * <ul>
 *   <li>{@link #push}: the manual "Push to Nolio" button on a library workout. The {@code ptrn_} id is
 *       kept on the training ({@code nolioWorkoutId}, and {@code nolioRemoteId} so webhook echoes are
 *       recognised) and the workout is dated on its creation day.</li>
 *   <li>{@link #upsertPlanned}: the calendar auto-sync ({@code NolioWorkoutSyncProvider}), which
 *       places each scheduled workout on its own date and keeps the id on its sync record.</li>
 * </ul>
 * v2 has no duplicate check and no partner id: a create is only sent when no id is known, and an
 * update whose target was deleted in Nolio (404) re-creates it.
 */
@Service
public class NolioPushService {

    private static final Logger log = LoggerFactory.getLogger(NolioPushService.class);
    static final String PLANNED_TRAINING_PREFIX = "ptrn_";

    private final NolioApiClient apiClient;
    private final NolioWorkoutMapper mapper;
    private final NolioSportCatalog sportCatalog;
    private final TrainingRepository trainingRepository;
    private final UserService userService;

    public NolioPushService(NolioApiClient apiClient,
                            NolioWorkoutMapper mapper,
                            NolioSportCatalog sportCatalog,
                            TrainingRepository trainingRepository,
                            UserService userService) {
        this.apiClient = apiClient;
        this.mapper = mapper;
        this.sportCatalog = sportCatalog;
        this.trainingRepository = trainingRepository;
        this.userService = userService;
    }

    /** Manual push of a library workout, by its owner. */
    public Training push(String userId, String trainingId) {
        User user = userService.getUserById(userId);
        Training training = loadOwned(userId, trainingId);
        requireConnected(user);

        training.setNolioSyncStatus(NolioSyncStatus.PENDING);
        training.setNolioSyncError(null);
        trainingRepository.save(training);
        try {
            String existing = isV2PlannedId(training.getNolioWorkoutId()) ? training.getNolioWorkoutId() : null;
            String plannedId = save(user, existing, mapper.toPayload(training, sportIdFor(user, training), athleteOf(user)));
            training.setNolioWorkoutId(plannedId);
            training.setNolioRemoteId(plannedId);
            training.setNolioSyncStatus(NolioSyncStatus.SYNCED);
            training.setNolioLastSyncedAt(LocalDateTime.now());
            training.setNolioSyncError(null);
        } catch (RuntimeException e) {
            training.setNolioSyncStatus(NolioSyncStatus.FAILED);
            training.setNolioSyncError(truncate(e.getMessage()));
            trainingRepository.save(training);
            throw e;
        }
        return trainingRepository.save(training);
    }

    /**
     * Creates (when {@code existingId} is null) or updates the planned training for a workout
     * scheduled on {@code date}. Returns its {@code ptrn_} id, which is new when Nolio had lost
     * the old one. Throws on failure, with Nolio's error message.
     */
    public String upsertPlanned(User user, Training training, LocalDate date, String title, String notes,
                                String existingId) {
        requireConnected(user);
        Map<String, Object> payload = mapper.toPayload(training, sportIdFor(user, training), athleteOf(user),
                date, title, notes);
        return save(user, isV2PlannedId(existingId) ? existingId : null, payload);
    }

    /** Delete the remote workout, if one exists. Called when a Training is deleted locally. */
    public void deleteRemote(User user, String nolioWorkoutId) {
        if (!NolioOAuthService.isConnected(user) || !isV2PlannedId(nolioWorkoutId)) return;
        try {
            apiClient.deletePlannedTraining(user, nolioWorkoutId);
        } catch (RuntimeException e) {
            log.warn("Nolio delete failed for workout {}: {}", nolioWorkoutId, e.getMessage());
        }
    }

    /** Deletes a planned training pushed by the calendar sync. Already gone counts as success. */
    public void deletePlanned(User user, String plannedId) {
        if (!NolioOAuthService.isConnected(user) || !isV2PlannedId(plannedId)) return;
        apiClient.deletePlannedTraining(user, plannedId);
    }

    private String save(User user, String plannedId, Map<String, Object> payload) {
        if (plannedId != null) {
            try {
                apiClient.updatePlannedTraining(user, plannedId, payload);
                return plannedId;
            } catch (NolioApiClient.NolioApiException e) {
                if (!e.isNotFound()) throw e;
                log.info("Nolio workout {} is gone (deleted in Nolio): recreating it", plannedId);
            }
        }
        if (payload.get("workout") == null) payload.remove("workout");
        JsonNode saved = apiClient.createPlannedTraining(user, payload);
        String createdId = saved == null ? null : saved.path("id").asText(null);
        if (createdId == null) {
            throw new IllegalStateException("Nolio create response carried no id");
        }
        return createdId;
    }

    private String sportIdFor(User user, Training training) {
        String sportId = sportCatalog.toNolioSportId(user, training.getSportType());
        if (sportId == null) {
            throw new ValidationException("Your Nolio account has no sport matching "
                    + training.getSportType() + ": enable it in Nolio first.", "NOLIO_SPORT_UNAVAILABLE");
        }
        return sportId;
    }

    private static void requireConnected(User user) {
        if (!NolioOAuthService.isConnected(user)) {
            throw new ValidationException("Connect Nolio first (or reconnect: Nolio moved to API v2).",
                    "NOLIO_NOT_CONNECTED");
        }
    }

    /** Only the owner pushes a training: its Nolio id is then deleted with the owner's token. */
    private Training loadOwned(String userId, String trainingId) {
        Training training = trainingRepository.findById(trainingId)
                .orElseThrow(() -> new ResourceNotFoundException("Training", trainingId));
        if (!userId.equals(training.getCreatedBy())) {
            throw new ForbiddenOperationException("Only the owner of a training can push it to Nolio", "NOT_TRAINING_OWNER");
        }
        return training;
    }

    private static NolioWorkoutMapper.Athlete athleteOf(User user) {
        return new NolioWorkoutMapper.Athlete(user.getFtp(), user.getFunctionalThresholdPace(), user.getCriticalSwimSpeed());
    }

    /** v1 stored a numeric id_partner here; only v2 {@code ptrn_} ids can be addressed. */
    static boolean isV2PlannedId(String id) {
        return id != null && id.startsWith(PLANNED_TRAINING_PREFIX);
    }

    private static String truncate(String message) {
        if (message == null) return null;
        return message.length() > 500 ? message.substring(0, 500) : message;
    }
}
