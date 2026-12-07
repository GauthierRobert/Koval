package com.koval.trainingplannerbackend.integration.nolio.webhook;

import com.fasterxml.jackson.databind.JsonNode;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.coach.ScheduledWorkout;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutRepository;
import com.koval.trainingplannerbackend.integration.nolio.NolioObjects;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioApiClient;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioOAuthService;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioSyncStatus;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioWorkoutSyncProvider;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncRecord;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncRecordRepository;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncStatus;
import com.koval.trainingplannerbackend.training.TrainingRepository;
import com.koval.trainingplannerbackend.training.model.Training;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Optional;

/**
 * Mirrors Nolio planned trainings ({@code planned.training.created|updated|deleted}):
 * a Nolio-native planned training is imported as a {@link Training} plus a
 * {@link ScheduledWorkout} on the planned date; edits and deletions in Nolio follow through.
 *
 * Echo handling: our own pushes come back as events too, and are skipped. They are recognised by
 * the {@code ptrn_} id the create call returned: kept on the {@link WorkoutSyncRecord} for the
 * calendar auto-sync, and in {@code Training.nolioRemoteId} for a manual "Push to Nolio". Koval
 * stays the source of truth for what it pushed: an edit made in Nolio to such a workout is not
 * copied back, and deleting it in Nolio only drops the link (a later change in Koval re-creates it).
 * The webhook dispatcher delays {@code created} events a little, so the record of a push that is
 * still in flight is saved before its echo is looked up.
 */
@Service
public class NolioPlannedSyncService {

    private static final Logger log = LoggerFactory.getLogger(NolioPlannedSyncService.class);

    private final UserRepository userRepository;
    private final NolioApiClient apiClient;
    private final NolioPlannedTrainingImportMapper mapper;
    private final TrainingRepository trainingRepository;
    private final ScheduledWorkoutRepository scheduledWorkoutRepository;
    private final WorkoutSyncRecordRepository syncRecordRepository;

    public NolioPlannedSyncService(UserRepository userRepository,
                                   NolioApiClient apiClient,
                                   NolioPlannedTrainingImportMapper mapper,
                                   TrainingRepository trainingRepository,
                                   ScheduledWorkoutRepository scheduledWorkoutRepository,
                                   WorkoutSyncRecordRepository syncRecordRepository) {
        this.userRepository = userRepository;
        this.apiClient = apiClient;
        this.mapper = mapper;
        this.trainingRepository = trainingRepository;
        this.scheduledWorkoutRepository = scheduledWorkoutRepository;
        this.syncRecordRepository = syncRecordRepository;
    }

    void handle(NolioWebhookEvent event) {
        String remoteId = event.objectId();
        if (remoteId == null) return;
        Optional<WorkoutSyncRecord> pushed = calendarPush(remoteId, event);
        if (pushed.isPresent()) {
            if (event.isDeletion()) onPushedCopyDeleted(pushed.get());
            else log.debug("Skipping echo of our calendar push {}", remoteId);
            return;
        }
        if (event.isDeletion()) {
            for (Training training : trainingRepository.findByNolioRemoteId(remoteId)) {
                if (!event.concerns(training.getCreatedBy())) continue;
                userRepository.findById(training.getCreatedBy())
                        .ifPresent(owner -> onRemoteDeleted(owner, training));
            }
            return;
        }
        for (String nolioUserId : NolioObjects.userIds(event.object())) {
            User user = userRepository.findByNolioUserId(nolioUserId)
                    .filter(NolioOAuthService::isConnected)
                    .filter(candidate -> event.concerns(candidate.getId()))
                    .orElse(null);
            if (user == null) {
                log.debug("Nolio planned training {} for unlinked user {}: skipped", remoteId, nolioUserId);
                continue;
            }
            Optional<Training> known = trainingRepository.findFirstByCreatedByAndNolioRemoteId(user.getId(), remoteId);
            if (known.isPresent() && isPushedByUs(known.get())) {
                log.debug("Skipping echo of our own Nolio push (training {})", known.get().getId());
                continue;
            }
            upsertImported(user, event.object(), remoteId, known.orElse(null));
        }
    }

    /** The calendar auto-sync record that created {@code remoteId}, if it was ours. */
    private Optional<WorkoutSyncRecord> calendarPush(String remoteId, NolioWebhookEvent event) {
        return syncRecordRepository.findFirstByProviderIdAndExternalRef(NolioWorkoutSyncProvider.PROVIDER_ID, remoteId)
                .filter(record -> event.concerns(record.getAthleteId()));
    }

    /** The athlete removed our pushed copy in Nolio: forget its id so a later change re-creates it. */
    private void onPushedCopyDeleted(WorkoutSyncRecord record) {
        record.setExternalRef(null);
        record.setStatus(WorkoutSyncStatus.DELETED);
        record.setNextRetryAt(null);
        syncRecordRepository.save(record);
        log.info("Nolio-side delete of calendar push {}/{}: sync link cleared", record.getSourceType(), record.getSourceId());
    }

    private static boolean isPushedByUs(Training training) {
        return training.getNolioWorkoutId() != null;
    }

    private void upsertImported(User user, JsonNode planned, String remoteId, Training existing) {
        // Lists (and possibly events) carry has_structured_workout only: the workout is on the detail.
        if (!planned.path("workout").isArray() && planned.path("has_structured_workout").asBoolean(false)) {
            JsonNode detail = apiClient.getPlannedTraining(user, remoteId);
            if (detail != null) planned = detail;
        }

        Training mapped = mapper.map(user, planned);
        if (mapped == null) {
            log.info("Nolio planned training {} has a sport we do not support: skipped", remoteId);
            return;
        }

        LocalDate plannedDate = parseDate(planned.path("date_start").asText(null));
        if (existing != null) {
            applyUpdate(existing, mapped);
            trainingRepository.save(existing);
            moveSchedule(user, existing, plannedDate);
            log.info("Updated imported training {} from Nolio planned training {}", existing.getId(), remoteId);
        } else {
            mapped.setCreatedBy(user.getId());
            mapped.setCreatedAt(LocalDateTime.now());
            mapped.setNolioRemoteId(remoteId);
            Training saved = trainingRepository.save(mapped);
            schedule(user, saved, plannedDate);
            log.info("Imported Nolio planned training {} as training {} for user {}", remoteId, saved.getId(), user.getId());
        }
    }

    private void applyUpdate(Training target, Training fromNolio) {
        target.setTitle(fromNolio.getTitle());
        target.setDescription(fromNolio.getDescription());
        target.setEstimatedDurationSeconds(fromNolio.getEstimatedDurationSeconds());
        target.setEstimatedDistance(fromNolio.getEstimatedDistance());
        target.setEstimatedTss(fromNolio.getEstimatedTss());
        if (fromNolio.getBlocks() != null && !fromNolio.getBlocks().isEmpty()) {
            target.setBlocks(fromNolio.getBlocks());
        }
    }

    private void schedule(User user, Training training, LocalDate date) {
        if (date == null) return;
        ScheduledWorkout workout = new ScheduledWorkout();
        workout.setTrainingId(training.getId());
        workout.setAthleteId(user.getId());
        workout.setAssignedBy(user.getId());
        workout.setScheduledDate(date);
        workout.setTss(training.getEstimatedTss());
        scheduledWorkoutRepository.save(workout);
    }

    private void moveSchedule(User user, Training training, LocalDate date) {
        if (date == null) return;
        importedSchedules(user, training).forEach(workout -> {
            if (!date.equals(workout.getScheduledDate())) {
                workout.setScheduledDate(date);
                scheduledWorkoutRepository.save(workout);
            }
        });
    }

    private void onRemoteDeleted(User user, Training training) {
        if (isPushedByUs(training)) {
            // The user removed our pushed workout in Nolio: drop the link so a
            // future push recreates it, but keep the Koval training itself.
            training.setNolioWorkoutId(null);
            training.setNolioRemoteId(null);
            training.setNolioSyncStatus(NolioSyncStatus.NONE);
            training.setNolioSyncError(null);
            trainingRepository.save(training);
            log.info("Nolio-side delete of pushed training {} — sync link cleared", training.getId());
        } else {
            List<ScheduledWorkout> schedules = importedSchedules(user, training);
            scheduledWorkoutRepository.deleteAll(schedules);
            trainingRepository.delete(training);
            log.info("Deleted imported training {} ({} schedule entries) after Nolio-side removal",
                    training.getId(), schedules.size());
        }
    }

    private List<ScheduledWorkout> importedSchedules(User user, Training training) {
        return scheduledWorkoutRepository.findByTrainingIdAndAthleteId(training.getId(), user.getId()).stream()
                // Safety net: the query applies the same predicate.
                .filter(w -> user.getId().equals(w.getAthleteId()))
                .toList();
    }

    private static LocalDate parseDate(String date) {
        if (date == null || date.isBlank()) return null;
        try {
            return LocalDate.parse(date);
        } catch (DateTimeParseException e) {
            return null;
        }
    }
}
