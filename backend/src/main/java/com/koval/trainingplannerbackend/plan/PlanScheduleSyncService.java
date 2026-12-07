package com.koval.trainingplannerbackend.plan;

import com.koval.trainingplannerbackend.coach.ScheduleStatus;
import com.koval.trainingplannerbackend.coach.ScheduledWorkout;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutRepository;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncSourceType;
import com.koval.trainingplannerbackend.integration.sync.events.WorkoutSyncCancelledEvent;
import com.koval.trainingplannerbackend.integration.sync.events.WorkoutSyncCreatedEvent;
import com.koval.trainingplannerbackend.training.TrainingRepository;
import com.koval.trainingplannerbackend.training.model.Training;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

/**
 * Keeps the calendar of {@link ScheduledWorkout}s in sync with a {@link TrainingPlan}'s
 * week/day structure: generation on activation, sync on edits, cancellation on pause,
 * pending cleanup on delete. Pure schedule-side logic — no plan state mutation.
 */
@Service
public class PlanScheduleSyncService {

    private final ScheduledWorkoutRepository scheduledWorkoutRepository;
    private final TrainingRepository trainingRepository;
    private final ApplicationEventPublisher eventPublisher;

    public PlanScheduleSyncService(ScheduledWorkoutRepository scheduledWorkoutRepository,
                                   TrainingRepository trainingRepository,
                                   ApplicationEventPublisher eventPublisher) {
        this.scheduledWorkoutRepository = scheduledWorkoutRepository;
        this.trainingRepository = trainingRepository;
        this.eventPublisher = eventPublisher;
    }

    /**
     * Notify the integration layer that workouts were placed on / removed from the calendar.
     * Routing plan-generated changes through the same {@code WorkoutSyncEvent} mechanism the
     * coach/self-schedule paths use means every registered integration (Polar, Garmin, …) gets
     * them with no plan-specific coupling.
     */
    private void publishCreated(Iterable<ScheduledWorkout> saved) {
        saved.forEach(sw -> eventPublisher.publishEvent(new WorkoutSyncCreatedEvent(
                sw.getAthleteId(), WorkoutSyncSourceType.SCHEDULED_WORKOUT, sw.getId())));
    }

    private void publishCancelled(Iterable<ScheduledWorkout> removed) {
        removed.forEach(sw -> eventPublisher.publishEvent(new WorkoutSyncCancelledEvent(
                sw.getAthleteId(), WorkoutSyncSourceType.SCHEDULED_WORKOUT, sw.getId())));
    }

    /**
     * Fetches every distinct training referenced by a plan in a single query, without workout
     * blocks: schedule generation only reads the estimated TSS / IF.
     */
    public Map<String, Training> fetchTrainingsForPlan(TrainingPlan plan) {
        List<String> ids = plan.getWeeks().stream()
                .flatMap(w -> w.getDays().stream())
                .flatMap(d -> d.getTrainingIds().stream())
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        return fetchTrainingSummaries(ids);
    }

    /** The trainings with these (distinct, non-null) ids that exist, by id, without blocks. */
    public Map<String, Training> fetchTrainingSummaries(List<String> ids) {
        if (ids.isEmpty()) return Map.of();
        return trainingRepository.findSummariesByIdIn(ids).stream()
                .collect(Collectors.toMap(Training::getId, t -> t, (a, b) -> a));
    }

    /**
     * Rebuilds future PENDING scheduled workouts from the plan's current structure.
     * Past/completed/skipped days are preserved. Used when an active plan is edited.
     */
    public void syncFutureScheduledWorkouts(TrainingPlan plan, String fallbackAthleteId) {
        LocalDate today = LocalDate.now();

        // PENDING and on or after today (!isBefore(today)).
        List<ScheduledWorkout> futurePending = scheduledWorkoutRepository
                .findIdsByPlanIdAndStatusAndScheduledDateGreaterThanEqual(plan.getId(), ScheduleStatus.PENDING, today);
        scheduledWorkoutRepository.deleteAllById(futurePending.stream().map(ScheduledWorkout::getId).toList());
        publishCancelled(futurePending);

        plan.getWeeks().forEach(week -> week.getDays().forEach(day -> {
            LocalDate date = computeDate(plan.getStartDate(), week.getWeekNumber(), day.getDayOfWeek());
            if (!date.isBefore(today)) day.getScheduledWorkoutIds().clear();
        }));

        List<String> targetAthleteIds = plan.getAthleteIds().isEmpty()
                ? List.of(fallbackAthleteId)
                : plan.getAthleteIds();

        buildAndPersistScheduledWorkouts(plan, targetAthleteIds, fallbackAthleteId, today, fetchTrainingsForPlan(plan));
    }

    /**
     * Builds {@link ScheduledWorkout}s for every (week, day, training, athlete) combination
     * scheduled on or after {@code cutoff}, persists them in one batch, and appends the saved
     * IDs back onto each {@link PlanDay#getScheduledWorkoutIds()}. Days may hold multiple
     * trainings (e.g. AM swim + PM bike) and each generates its own ScheduledWorkout per athlete.
     */
    public void buildAndPersistScheduledWorkouts(TrainingPlan plan, List<String> athleteIds,
                                                 String assignedBy, LocalDate cutoff,
                                                 Map<String, Training> trainingById) {
        record DayWorkout(PlanDay day, ScheduledWorkout sw) {}

        List<DayWorkout> pairs = plan.getWeeks().stream()
                .flatMap(week -> week.getDays().stream().map(day -> Map.entry(week, day)))
                .filter(e -> !computeDate(plan.getStartDate(), e.getKey().getWeekNumber(),
                        e.getValue().getDayOfWeek()).isBefore(cutoff))
                .flatMap(e -> {
                    PlanDay day = e.getValue();
                    LocalDate date = computeDate(plan.getStartDate(), e.getKey().getWeekNumber(), day.getDayOfWeek());
                    return day.getTrainingIds().stream()
                            .filter(Objects::nonNull)
                            .flatMap(trainingId -> {
                                Training training = trainingById.get(trainingId);
                                return athleteIds.stream().map(athleteId ->
                                        new DayWorkout(day, newScheduledWorkout(plan.getId(), trainingId,
                                                day, athleteId, assignedBy, date, training)));
                            });
                })
                .toList();

        if (pairs.isEmpty()) return;

        List<ScheduledWorkout> saved = scheduledWorkoutRepository.saveAll(
                pairs.stream().map(DayWorkout::sw).toList());
        for (int i = 0; i < pairs.size(); i++) {
            pairs.get(i).day().getScheduledWorkoutIds().add(saved.get(i).getId());
        }
        publishCreated(saved);
    }

    /**
     * Cancel future PENDING scheduled workouts for the plan, and clear the corresponding
     * scheduledWorkoutId references on cancelled days. Past days remain untouched.
     */
    public void cancelFuturePendingForPlan(TrainingPlan plan) {
        LocalDate today = LocalDate.now();

        // PENDING and strictly after today (isAfter(today)).
        List<ScheduledWorkout> future = scheduledWorkoutRepository
                .findIdsByPlanIdAndStatusAndScheduledDateGreaterThan(plan.getId(), ScheduleStatus.PENDING, today);
        scheduledWorkoutRepository.deleteAllById(future.stream().map(ScheduledWorkout::getId).toList());
        publishCancelled(future);

        plan.getWeeks().forEach(week -> week.getDays().stream()
                .filter(day -> !day.getScheduledWorkoutIds().isEmpty())
                .filter(day -> computeDate(plan.getStartDate(), week.getWeekNumber(), day.getDayOfWeek()).isAfter(today))
                .forEach(day -> day.getScheduledWorkoutIds().clear()));
    }

    /** Delete only PENDING scheduled workouts for the plan; completed/skipped history is kept. */
    public void deletePendingForPlan(String planId) {
        List<ScheduledWorkout> pending = scheduledWorkoutRepository
                .findIdsByPlanIdAndStatus(planId, ScheduleStatus.PENDING);
        scheduledWorkoutRepository.deleteAllById(pending.stream().map(ScheduledWorkout::getId).toList());
        publishCancelled(pending);
    }

    private static ScheduledWorkout newScheduledWorkout(String planId, String trainingId,
                                                        PlanDay day, String athleteId,
                                                        String assignedBy, LocalDate date, Training training) {
        ScheduledWorkout sw = new ScheduledWorkout();
        sw.setTrainingId(trainingId);
        sw.setAthleteId(athleteId);
        sw.setAssignedBy(assignedBy);
        sw.setScheduledDate(date);
        sw.setNotes(day.getNotes());
        sw.setPlanId(planId);
        sw.setStatus(ScheduleStatus.PENDING);
        if (training != null && training.getEstimatedTss() != null) {
            sw.setTss(training.getEstimatedTss());
            sw.setIntensityFactor(training.getEstimatedIf());
        }
        return sw;
    }

    static LocalDate computeDate(LocalDate planStartDate, int weekNumber, DayOfWeek dayOfWeek) {
        LocalDate weekStart = planStartDate.plusWeeks(weekNumber - 1);
        LocalDate monday = weekStart.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        return monday.plusDays(dayOfWeek.getValue() - 1);
    }
}
