package com.koval.trainingplannerbackend.plan;

import com.koval.trainingplannerbackend.coach.ScheduleStatus;
import com.koval.trainingplannerbackend.coach.ScheduledWorkout;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutRepository;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Collectors;

/**
 * Read-only analytics over training plans: progress counts, weekly TSS breakdown,
 * active-plan dashboard summary, per-athlete progress for the coach view.
 *
 * <p>A plan can be activated for several athletes ({@link TrainingPlan#getAthleteIds()}): each
 * gets their own {@link ScheduledWorkout}s carrying the plan id. Figures are therefore scoped to
 * one athlete wherever one is known (the coach's athlete view, an athlete looking at a plan
 * assigned to them). The unscoped {@link #getProgress(String)} / {@link #getAnalytics(String)}
 * aggregate every athlete; there the weekly TSS target is multiplied by the number of athletes so
 * the adherence ratio stays meaningful.
 *
 * <p>Lives alongside {@link TrainingPlanService} (which owns lifecycle / writes) but
 * intentionally does not modify any state.
 */
@Service
public class PlanAnalyticsService {

    private final TrainingPlanRepository planRepository;
    private final ScheduledWorkoutRepository scheduledWorkoutRepository;

    public PlanAnalyticsService(TrainingPlanRepository planRepository,
                                ScheduledWorkoutRepository scheduledWorkoutRepository) {
        this.planRepository = planRepository;
        this.scheduledWorkoutRepository = scheduledWorkoutRepository;
    }

    /**
     * Returns plan summaries for an athlete including progress and analytics scoped to that
     * athlete's own scheduled workouts, used by the coach dashboard.
     */
    public List<AthletePlanSummary> listPlansByAthleteWithProgress(String athleteId) {
        List<TrainingPlan> plans = planRepository.findByAthleteIdsContaining(athleteId);
        if (plans.isEmpty()) return List.of();

        List<String> planIds = plans.stream().map(TrainingPlan::getId).toList();
        Map<String, List<ScheduledWorkout>> workoutsByPlan = scheduledWorkoutRepository
                .findByPlanIdInAndAthleteId(planIds, athleteId).stream()
                .collect(Collectors.groupingBy(ScheduledWorkout::getPlanId));

        return plans.stream()
                .map(plan -> {
                    List<ScheduledWorkout> workouts = workoutsByPlan.getOrDefault(plan.getId(), List.of());
                    return AthletePlanSummary.from(plan,
                            computeCurrentWeek(plan.getStartDate()),
                            computeProgress(plan, workouts),
                            computeAnalytics(plan, workouts, athleteId));
                })
                .toList();
    }

    /**
     * Returns a lightweight summary of the user's active plan for dashboard display.
     * Checks plans created by the user and plans assigned to the user as athlete. Counts are the
     * user's own workouts when they follow the plan, else every athlete's (a coach's own plan).
     */
    public ActivePlanSummary getActivePlan(String userId) {
        TrainingPlan plan = planRepository.findByCreatedByAndStatus(userId, PlanStatus.ACTIVE).stream()
                .findFirst()
                .or(() -> planRepository.findByAthleteIdsContainingAndStatus(userId, PlanStatus.ACTIVE).stream()
                        .findFirst())
                .orElse(null);

        if (plan == null) return null;

        int currentWeek = computeCurrentWeek(plan.getStartDate());
        List<ScheduledWorkout> planWorkouts = loadWorkouts(plan.getId(), followsPlan(plan, userId) ? userId : null);

        // Build scheduledWorkoutId → weekNumber index. Two scheduled workouts on the
        // same day across weeks would collide; ((a, b) -> a) keeps the first week seen.
        Map<String, Integer> swToWeek = plan.getWeeks().stream()
                .flatMap(week -> week.getDays().stream()
                        .flatMap(day -> day.getScheduledWorkoutIds().stream()
                                .map(swId -> Map.entry(swId, week.getWeekNumber()))))
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue, (a, b) -> a));

        PlanWeek currentPlanWeek = plan.getWeeks().stream()
                .filter(w -> w.getWeekNumber() == currentWeek)
                .findFirst()
                .orElse(null);

        int weekRemaining = 0;
        int weekActualTss = 0;
        int totalCompleted = 0;

        for (ScheduledWorkout sw : planWorkouts) {
            if (sw.getStatus() == ScheduleStatus.COMPLETED) totalCompleted++;
            Integer weekNum = swToWeek.get(sw.getId());
            if (weekNum != null && weekNum == currentWeek) {
                if (sw.getStatus() == ScheduleStatus.PENDING) weekRemaining++;
                if (sw.getStatus() == ScheduleStatus.COMPLETED && sw.getTss() != null) weekActualTss += sw.getTss();
            }
        }

        int completionPercent = planWorkouts.isEmpty() ? 0 : 100 * totalCompleted / planWorkouts.size();

        Optional<PlanWeek> weekOpt = Optional.ofNullable(currentPlanWeek);
        return new ActivePlanSummary(
                plan.getId(), plan.getTitle(), plan.getStatus(),
                currentWeek, plan.getDurationWeeks(),
                weekOpt.map(PlanWeek::getLabel).orElse(null),
                completionPercent, weekRemaining,
                weekOpt.map(PlanWeek::getTargetTss).orElse(null),
                weekActualTss);
    }

    /** Progress over every athlete of the plan (MCP / AI tools). */
    public PlanProgress getProgress(String planId) {
        return getProgress(planId, null);
    }

    /** Progress of one athlete on the plan, or of every athlete when {@code athleteId} is null. */
    public PlanProgress getProgress(String planId, String athleteId) {
        return getProgress(requirePlan(planId), athleteId);
    }

    /** {@link #getProgress(String, String)} on a plan the caller already loaded. */
    public PlanProgress getProgress(TrainingPlan plan, String athleteId) {
        return computeProgress(plan, loadWorkouts(plan.getId(), athleteId));
    }

    /** Analytics over every athlete of the plan (MCP / AI tools). */
    public PlanAnalytics getAnalytics(String planId) {
        return getAnalytics(planId, null);
    }

    /**
     * Computes detailed analytics for a training plan including per-week actual vs target TSS
     * comparison and overall adherence, for one athlete or (null) every athlete of the plan.
     */
    public PlanAnalytics getAnalytics(String planId, String athleteId) {
        return getAnalytics(requirePlan(planId), athleteId);
    }

    /** {@link #getAnalytics(String, String)} on a plan the caller already loaded. */
    public PlanAnalytics getAnalytics(TrainingPlan plan, String athleteId) {
        return computeAnalytics(plan, loadWorkouts(plan.getId(), athleteId), athleteId);
    }

    /**
     * Which athlete a caller who passed the plan access check sees figures for.
     * An athlete following a plan they don't own only ever sees their own; the owner sees the
     * requested athlete (who must follow the plan), else the aggregate — or their own when they
     * are the plan's only athlete.
     *
     * @return the athlete id to scope to, or null for the aggregate
     * @throws ValidationException when the requested athlete does not follow the plan
     */
    public String resolveScope(String planId, String callerId, String requestedAthleteId) {
        return resolveScope(requirePlan(planId), callerId, requestedAthleteId);
    }

    /** {@link #resolveScope(String, String, String)} on a plan the caller already loaded. */
    public String resolveScope(TrainingPlan plan, String callerId, String requestedAthleteId) {
        boolean owner = callerId.equals(plan.getCreatedBy());
        if (!owner) return callerId;
        if (requestedAthleteId != null && !requestedAthleteId.isBlank()) {
            if (!requestedAthleteId.equals(callerId) && !followsPlan(plan, requestedAthleteId)) {
                throw new ValidationException("This athlete does not follow the plan");
            }
            return requestedAthleteId;
        }
        return plan.getAthleteIds() == null || plan.getAthleteIds().isEmpty() ? callerId : null;
    }

    private static boolean followsPlan(TrainingPlan plan, String userId) {
        List<String> athletes = plan.getAthleteIds();
        if (athletes == null || athletes.isEmpty()) return userId.equals(plan.getCreatedBy());
        return athletes.contains(userId);
    }

    private List<ScheduledWorkout> loadWorkouts(String planId, String athleteId) {
        return athleteId == null
                ? scheduledWorkoutRepository.findByPlanId(planId)
                : scheduledWorkoutRepository.findByPlanIdAndAthleteId(planId, athleteId);
    }

    static PlanProgress computeProgress(TrainingPlan plan, List<ScheduledWorkout> planWorkouts) {
        Map<ScheduleStatus, Long> counts = planWorkouts.stream()
                .collect(Collectors.groupingBy(
                        sw -> Optional.ofNullable(sw.getStatus()).orElse(ScheduleStatus.PENDING),
                        Collectors.counting()));

        int completed = counts.getOrDefault(ScheduleStatus.COMPLETED, 0L).intValue();
        int skipped = counts.getOrDefault(ScheduleStatus.SKIPPED, 0L).intValue();
        int pending = counts.getOrDefault(ScheduleStatus.PENDING, 0L).intValue();
        int missed = counts.getOrDefault(ScheduleStatus.MISSED, 0L).intValue();

        return PlanProgress.of(plan.getId(), completed, skipped, pending, missed,
                computeCurrentWeek(plan.getStartDate()));
    }

    static PlanAnalytics computeAnalytics(TrainingPlan plan, List<ScheduledWorkout> planWorkouts,
                                          String athleteId) {
        Map<String, Integer> swToWeek = new HashMap<>();
        for (PlanWeek week : plan.getWeeks()) {
            for (PlanDay day : week.getDays()) {
                for (String swId : day.getScheduledWorkoutIds()) {
                    swToWeek.put(swId, week.getWeekNumber());
                }
            }
        }

        Map<Integer, List<ScheduledWorkout>> byWeek = new HashMap<>();
        for (ScheduledWorkout sw : planWorkouts) {
            Integer weekNum = swToWeek.get(sw.getId());
            if (weekNum == null) weekNum = 0;
            byWeek.computeIfAbsent(weekNum, k -> new ArrayList<>()).add(sw);
        }

        // Aggregate view: each athlete has the full weekly target.
        int athleteCount = athleteId != null ? 1 : (int) Math.max(1, planWorkouts.stream()
                .map(ScheduledWorkout::getAthleteId).filter(Objects::nonNull).distinct().count());

        int totalTargetTss = 0;
        int totalActualTss = 0;
        int totalCompleted = 0;
        int totalWorkouts = planWorkouts.size();

        List<PlanWeekAnalytics> weeklyBreakdown = new ArrayList<>();
        for (PlanWeek week : plan.getWeeks()) {
            List<ScheduledWorkout> weekWorkouts = byWeek.getOrDefault(week.getWeekNumber(), List.of());
            int weekActualTss = 0;
            int weekCompleted = 0;

            for (ScheduledWorkout sw : weekWorkouts) {
                if (sw.getStatus() == ScheduleStatus.COMPLETED) {
                    weekCompleted++;
                    if (sw.getTss() != null) weekActualTss += sw.getTss();
                }
            }

            Integer weekTarget = week.getTargetTss() == null ? null : week.getTargetTss() * athleteCount;
            if (weekTarget != null) totalTargetTss += weekTarget;
            totalActualTss += weekActualTss;
            totalCompleted += weekCompleted;

            weeklyBreakdown.add(PlanWeekAnalytics.of(
                    week.getWeekNumber(), week.getLabel(), weekTarget,
                    weekActualTss, weekCompleted, weekWorkouts.size()));
        }

        int currentWeek = computeCurrentWeek(plan.getStartDate());
        int completionPercent = totalWorkouts > 0 ? 100 * totalCompleted / totalWorkouts : 0;
        double rawAdherence = PlanWeekAnalytics.rawAdherence(totalActualTss, totalTargetTss);

        return new PlanAnalytics(plan.getId(), plan.getTitle(), plan.getStatus(),
                currentWeek, plan.getDurationWeeks(), completionPercent,
                Math.min(100.0, rawAdherence), rawAdherence,
                totalTargetTss, totalActualTss, weeklyBreakdown, athleteId);
    }

    private TrainingPlan requirePlan(String planId) {
        return planRepository.findById(planId)
                .orElseThrow(() -> new ResourceNotFoundException("TrainingPlan", planId));
    }

    static int computeCurrentWeek(LocalDate startDate) {
        if (startDate == null) return 0;
        long daysSinceStart = LocalDate.now().toEpochDay() - startDate.toEpochDay();
        if (daysSinceStart < 0) return 0;
        return (int) (daysSinceStart / 7) + 1;
    }
}
