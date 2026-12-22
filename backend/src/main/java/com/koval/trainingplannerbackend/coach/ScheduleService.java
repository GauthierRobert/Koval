package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncSourceType;
import com.koval.trainingplannerbackend.integration.sync.events.WorkoutSyncCancelledEvent;
import com.koval.trainingplannerbackend.integration.sync.events.WorkoutSyncCreatedEvent;
import com.koval.trainingplannerbackend.integration.sync.events.WorkoutSyncUpdatedEvent;
import com.koval.trainingplannerbackend.notification.NotificationService;
import org.springframework.context.ApplicationEventPublisher;
import com.koval.trainingplannerbackend.training.TrainingAccessService;
import com.koval.trainingplannerbackend.training.TrainingRepository;
import com.koval.trainingplannerbackend.training.history.AnalyticsService;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import com.koval.trainingplannerbackend.training.model.Training;
import org.springframework.stereotype.Service;
import org.springframework.util.Assert;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Scheduling business logic: workout creation, completion (with synthetic session
 * generation when no real session exists), rescheduling, and deletion.
 *
 * <p>Response-DTO enrichment (training metadata, plan-week context, club-session merging)
 * lives in {@link ScheduledWorkoutEnrichmentService}.
 */
@Service
public class ScheduleService {

    private final ScheduledWorkoutRepository scheduledWorkoutRepository;
    private final TrainingRepository trainingRepository;
    private final ScheduledWorkoutService scheduledWorkoutService;
    private final CompletedSessionRepository completedSessionRepository;
    private final AnalyticsService analyticsService;
    private final NotificationService notificationService;
    private final UserRepository userRepository;
    private final ScheduledWorkoutEnrichmentService enrichmentService;
    private final ApplicationEventPublisher eventPublisher;
    private final TrainingAccessService trainingAccessService;
    private final ScheduledWorkoutAccessService accessService;

    public ScheduleService(ScheduledWorkoutRepository scheduledWorkoutRepository,
            TrainingRepository trainingRepository,
            ScheduledWorkoutService scheduledWorkoutService,
            CompletedSessionRepository completedSessionRepository,
            AnalyticsService analyticsService,
            NotificationService notificationService,
            UserRepository userRepository,
            ScheduledWorkoutEnrichmentService enrichmentService,
            ApplicationEventPublisher eventPublisher,
            TrainingAccessService trainingAccessService,
            ScheduledWorkoutAccessService accessService) {
        this.accessService = accessService;
        this.scheduledWorkoutRepository = scheduledWorkoutRepository;
        this.trainingRepository = trainingRepository;
        this.scheduledWorkoutService = scheduledWorkoutService;
        this.completedSessionRepository = completedSessionRepository;
        this.analyticsService = analyticsService;
        this.notificationService = notificationService;
        this.userRepository = userRepository;
        this.enrichmentService = enrichmentService;
        this.eventPublisher = eventPublisher;
        this.trainingAccessService = trainingAccessService;
    }

    /**
     * Mark a scheduled workout as completed.
     * <p>
     * If a real (non-synthetic) completed session is already linked, the workout
     * is simply marked complete. Otherwise a synthetic {@link CompletedSession} is
     * created from the planned training data and the user's load metrics are
     * recomputed.
     *
     * @param scheduledWorkoutId the scheduled workout to complete
     * @return the updated {@link ScheduledWorkout}
     * @throws ResourceNotFoundException if the scheduled workout is not found
     */
    public ScheduledWorkout markCompleted(String scheduledWorkoutId) {
        return markCompleted(scheduledWorkoutId, null, null);
    }

    /**
     * Mark a scheduled workout as completed, optionally overriding the load the synthetic session
     * records (a coach entering the athlete's reported TSS/IF). The overrides are ignored when a
     * real recorded session is already linked: its measured values win.
     *
     * @param tssOverride             TSS to record instead of the planned estimate, or null
     * @param intensityFactorOverride IF to record instead of the planned estimate, or null
     */
    public ScheduledWorkout markCompleted(String scheduledWorkoutId, Integer tssOverride,
                                          Double intensityFactorOverride) {
        ScheduledWorkout workout = scheduledWorkoutRepository.findById(scheduledWorkoutId)
                .orElseThrow(() -> new ResourceNotFoundException("Scheduled workout", scheduledWorkoutId));

        if (workout.getSessionId() != null) {
            // A missing session or a null flag reads as not synthetic, as before.
            boolean isSynthetic = completedSessionRepository.existsByIdAndSyntheticCompletionTrue(workout.getSessionId());
            if (!isSynthetic) {
                // The workout was just loaded (full document): complete it without reloading.
                return scheduledWorkoutService.markCompleted(workout,
                        workout.getTss(), workout.getIntensityFactor(), workout.getSessionId());
            }
            completedSessionRepository.deleteById(workout.getSessionId());
        }

        // Block-free: only the title, sport and estimates are read (here and in the notification).
        Assert.notNull(workout.getTrainingId(), "The given id must not be null");
        Training training = trainingRepository.findSummariesByIdIn(List.of(workout.getTrainingId())).stream()
                .findFirst().orElse(null);
        CompletedSession session = buildSyntheticSession(workout, training);
        Optional.ofNullable(tssOverride).map(Integer::doubleValue).ifPresent(session::setTss);
        Optional.ofNullable(intensityFactorOverride).ifPresent(session::setIntensityFactor);

        CompletedSession saved = completedSessionRepository.save(session);
        analyticsService.recomputeAndSaveUserLoad(workout.getAthleteId());

        ScheduledWorkout result = scheduledWorkoutService.markCompleted(scheduledWorkoutId,
                Optional.ofNullable(saved.getTss()).map(Double::intValue).orElse(null),
                saved.getIntensityFactor(),
                saved.getId());

        notifyCoachOfCompletion(workout, training);

        return result;
    }

    private CompletedSession buildSyntheticSession(ScheduledWorkout workout, Training training) {
        CompletedSession session = new CompletedSession();
        session.setUserId(workout.getAthleteId());
        session.setSyntheticCompletion(true);
        session.setScheduledWorkoutId(workout.getId());
        session.setCompletedAt(Optional.ofNullable(workout.getScheduledDate())
                .map(d -> d.atTime(12, 0))
                .orElseGet(LocalDateTime::now));

        if (training != null) {
            session.setTitle(training.getTitle());
            session.setSportType(Optional.ofNullable(training.getSportType()).map(Enum::name).orElse("CYCLING"));
            Optional.ofNullable(training.getEstimatedDurationSeconds()).ifPresent(session::setTotalDurationSeconds);
            Optional.ofNullable(training.getEstimatedTss()).map(Integer::doubleValue).ifPresent(session::setTss);
            Optional.ofNullable(training.getEstimatedIf()).ifPresent(session::setIntensityFactor);
        }
        return session;
    }

    private void notifyCoachOfCompletion(ScheduledWorkout workout, Training training) {
        String coachId = workout.getAssignedBy();
        if (coachId == null || coachId.equals(workout.getAthleteId())) return;

        String athleteName = userRepository.findById(workout.getAthleteId())
                .map(User::getDisplayName).orElse("An athlete");
        String trainingTitle = Optional.ofNullable(training)
                .map(Training::getTitle).orElse("a workout");

        notificationService.sendToUsers(
                List.of(coachId),
                "Workout Completed",
                athleteName + " completed \"" + trainingTitle + "\"",
                Map.of("type", "WORKOUT_COMPLETED",
                       "athleteId", workout.getAthleteId(),
                       "trainingId", workout.getTrainingId()),
                "workoutCompletedCoach");
    }

    // ── Controller-delegated operations ───────────────────────────────────────

    public ScheduledWorkoutResponse scheduleWorkout(String userId, ScheduleRequest request) {
        // Client-supplied trainingId: the caller must be able to read it.
        if (request.trainingId() != null) {
            trainingAccessService.loadReadable(userId, request.trainingId());
        }
        ScheduledWorkout workout = new ScheduledWorkout();
        workout.setTrainingId(request.trainingId());
        workout.setAthleteId(userId);
        workout.setAssignedBy(userId);
        workout.setScheduledDate(request.scheduledDate());
        workout.setNotes(request.notes());
        workout.setStatus(ScheduleStatus.PENDING);

        ScheduledWorkout saved = scheduledWorkoutRepository.save(workout);
        eventPublisher.publishEvent(new WorkoutSyncCreatedEvent(
                saved.getAthleteId(), WorkoutSyncSourceType.SCHEDULED_WORKOUT, saved.getId()));
        return enrichmentService.enrichSingle(saved);
    }

    public List<ScheduledWorkoutResponse> getMySchedule(String userId, LocalDate start, LocalDate end,
            boolean includeClubSessions) {
        List<ScheduledWorkout> workouts = scheduledWorkoutRepository
                .findByAthleteIdAndScheduledDateBetween(userId, start.minusDays(1), end.plusDays(1));
        if (includeClubSessions) {
            return enrichmentService.getUnifiedSchedule(workouts, userId, start, end);
        }
        return enrichmentService.enrichList(workouts);
    }

    public void deleteScheduledWorkout(String userId, String id) {
        ScheduledWorkout workout = scheduledWorkoutRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Scheduled workout", id));
        if (!userId.equals(workout.getAthleteId())) {
            throw new ForbiddenOperationException("Not authorized to delete this workout");
        }
        scheduledWorkoutRepository.deleteById(id);
        eventPublisher.publishEvent(new WorkoutSyncCancelledEvent(
                workout.getAthleteId(), WorkoutSyncSourceType.SCHEDULED_WORKOUT, id));
    }

    public ScheduledWorkoutResponse rescheduleWorkout(String userId, String id, LocalDate newDate) {
        // Same rule as complete/skip: the athlete, the assigner or any coach of the athlete.
        ScheduledWorkout workout = accessService.requireAccessible(userId, id);
        if (workout.getStatus() == null || !workout.getStatus().isOpen()) {
            throw new ValidationException("Only pending or missed workouts can be rescheduled");
        }

        workout.setScheduledDate(newDate);
        // A missed workout moved to a new date is planned again (the nightly job re-marks it
        // MISSED if the new date is also in the past).
        workout.setStatus(ScheduleStatus.PENDING);
        ScheduledWorkout saved = scheduledWorkoutRepository.save(workout);
        eventPublisher.publishEvent(new WorkoutSyncUpdatedEvent(
                saved.getAthleteId(), WorkoutSyncSourceType.SCHEDULED_WORKOUT, saved.getId()));
        return enrichmentService.enrichSingle(saved);
    }

    /**
     * Takes back a skip: the workout is planned again, or MISSED when it is already overdue (what
     * {@link MissedWorkoutJob} would make of it the next night).
     *
     * @throws ValidationException if the workout is not skipped
     */
    public ScheduledWorkoutResponse unskipWorkout(String userId, String id) {
        ScheduledWorkout workout = accessService.requireAccessible(userId, id);
        if (workout.getStatus() != ScheduleStatus.SKIPPED) {
            throw new ValidationException("Only skipped workouts can be planned again");
        }

        String timeZone = userRepository.findById(workout.getAthleteId()).map(User::getTimeZone).orElse(null);
        boolean overdue = workout.getScheduledDate() != null
                && workout.getScheduledDate().isBefore(MissedWorkoutJob.cutoff(Instant.now(), timeZone));
        workout.setStatus(overdue ? ScheduleStatus.MISSED : ScheduleStatus.PENDING);
        ScheduledWorkout saved = scheduledWorkoutRepository.save(workout);
        if (!overdue) {
            // Skipping leaves the copies on connected apps, but they miss the edits made meanwhile.
            eventPublisher.publishEvent(new WorkoutSyncUpdatedEvent(
                    saved.getAthleteId(), WorkoutSyncSourceType.SCHEDULED_WORKOUT, saved.getId()));
        }
        return enrichmentService.enrichSingle(saved);
    }
}
