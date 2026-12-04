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
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.Map;

/**
 * Orchestrates pushing a {@link Training} to the user's Nolio calendar (API v2
 * {@code planned/trainings/}): sets the sync status, maps the payload, calls the API,
 * and records the result.
 *
 * v2 has no {@code id_partner}: the {@code ptrn_...} id returned on create is stored in
 * {@link Training#getNolioWorkoutId()} (and {@link Training#getNolioRemoteId()}, which lets
 * webhook echoes of our own push be skipped) and every later update or delete addresses it.
 * There is no duplicate check on Nolio's side, so a create is only sent when no id is stored.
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

    /** Synchronous push: used by the manual "Push to Nolio" endpoint. */
    public Training push(String userId, String trainingId) {
        User user = userService.getUserById(userId);
        Training training = loadOwned(userId, trainingId);
        return pushInternal(user, training);
    }

    /** No-op unless the user has enabled auto-sync and holds a v2 Nolio connection. */
    public void autoSyncIfEnabled(String userId, Training training) {
        if (training == null || training.getId() == null) return;
        // Trainings imported FROM Nolio must never be pushed back: that would create a
        // second Nolio object (v2 has no duplicate check).
        if (training.getNolioRemoteId() != null && training.getNolioWorkoutId() == null) return;
        User user = userService.findById(userId).orElse(null);
        if (user == null) return;
        if (!Boolean.TRUE.equals(user.getNolioAutoSyncWorkouts())) return;
        if (!NolioOAuthService.isConnected(user)) return;
        pushAsync(userId, training.getId());
    }

    /**
     * Async push: used by the auto-sync hook after training CRUD. Failures are recorded on
     * the Training document since the user action that triggered this has already returned.
     */
    @Async
    public void pushAsync(String userId, String trainingId) {
        try {
            push(userId, trainingId);
        } catch (RuntimeException e) {
            log.warn("Async Nolio push failed for training {}: {}", trainingId, e.getMessage());
        }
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

    private Training pushInternal(User user, Training training) {
        if (!NolioOAuthService.isConnected(user)) {
            throw new ValidationException("Connect Nolio first (or reconnect: Nolio moved to API v2).",
                    "NOLIO_NOT_CONNECTED");
        }

        training.setNolioSyncStatus(NolioSyncStatus.PENDING);
        training.setNolioSyncError(null);
        trainingRepository.save(training);

        try {
            String sportId = sportCatalog.toNolioSportId(user, training.getSportType());
            if (sportId == null) {
                throw new ValidationException("Your Nolio account has no sport matching "
                        + training.getSportType() + ": enable it in Nolio first.", "NOLIO_SPORT_UNAVAILABLE");
            }
            Map<String, Object> payload = mapper.toPayload(training, sportId, athleteOf(user));
            String plannedId = isV2PlannedId(training.getNolioWorkoutId()) ? training.getNolioWorkoutId() : null;
            JsonNode saved = null;
            if (plannedId != null) {
                try {
                    saved = apiClient.updatePlannedTraining(user, plannedId, payload);
                } catch (NolioApiClient.NolioApiException e) {
                    if (!e.isNotFound()) throw e;
                    log.info("Nolio workout {} is gone (deleted in Nolio): recreating it", plannedId);
                    plannedId = null;
                }
            }
            if (plannedId == null) {
                if (payload.get("workout") == null) payload.remove("workout");
                saved = apiClient.createPlannedTraining(user, payload);
                plannedId = saved == null ? null : saved.path("id").asText(null);
                if (plannedId == null) {
                    throw new IllegalStateException("Nolio create response carried no id");
                }
            }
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
