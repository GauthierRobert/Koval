package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.coach.dto.AthleteResponse;
import com.koval.trainingplannerbackend.training.TrainingRepository;
import com.koval.trainingplannerbackend.training.model.Training;
import org.springframework.stereotype.Service;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Weekly plan compliance of a coach's roster: for each athlete, what was planned for the week
 * (count, duration, TSS) and what became of it (completed, skipped, missed, still pending).
 *
 * <p>{@code compliancePercent} = completed / due, where "due" means every workout whose day has
 * passed or that already has an outcome (completed, skipped, missed). Future pending workouts are
 * left out so a week in progress is not penalised; it is null when nothing is due yet.
 */
@Service
public class CoachComplianceService {

    private final CoachService coachService;
    private final ScheduledWorkoutRepository scheduledWorkoutRepository;
    private final TrainingRepository trainingRepository;

    public CoachComplianceService(CoachService coachService,
                                  ScheduledWorkoutRepository scheduledWorkoutRepository,
                                  TrainingRepository trainingRepository) {
        this.coachService = coachService;
        this.scheduledWorkoutRepository = scheduledWorkoutRepository;
        this.trainingRepository = trainingRepository;
    }

    public record AthleteCompliance(
            String athleteId,
            String displayName,
            String profilePicture,
            int planned,
            int plannedDurationSeconds,
            int plannedTss,
            int completed,
            int completedDurationSeconds,
            int completedTss,
            int skipped,
            int missed,
            int pending,
            int due,
            Integer compliancePercent) {}

    public record WeeklyComplianceResponse(
            LocalDate weekStart,
            LocalDate weekEnd,
            List<AthleteCompliance> athletes) {}

    /**
     * Compliance of every athlete the coach can see (groups and managed clubs) for the week that
     * contains {@code anyDayOfWeek} (Monday to Sunday).
     */
    public WeeklyComplianceResponse getWeeklyCompliance(String coachId, LocalDate anyDayOfWeek) {
        LocalDate weekStart = anyDayOfWeek.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        LocalDate weekEnd = weekStart.plusDays(6);

        List<AthleteResponse> athletes = coachService.getAthletes(coachId).stream()
                .filter(a -> !a.id().equals(coachId))
                .toList();
        if (athletes.isEmpty()) return new WeeklyComplianceResponse(weekStart, weekEnd, List.of());

        List<String> athleteIds = athletes.stream().map(AthleteResponse::id).toList();
        Map<String, List<ScheduledWorkout>> byAthlete = scheduledWorkoutRepository
                .findByAthleteIdInAndScheduledDateBetween(athleteIds, weekStart.minusDays(1), weekEnd.plusDays(1))
                .stream()
                .filter(sw -> sw.getScheduledDate() != null
                        && !sw.getScheduledDate().isBefore(weekStart) && !sw.getScheduledDate().isAfter(weekEnd))
                .collect(Collectors.groupingBy(ScheduledWorkout::getAthleteId));

        List<String> trainingIds = byAthlete.values().stream().flatMap(List::stream)
                .map(ScheduledWorkout::getTrainingId).filter(Objects::nonNull).distinct().toList();
        Map<String, Training> trainingsById = trainingIds.isEmpty() ? Map.of()
                : trainingRepository.findSummariesByIdIn(trainingIds).stream()
                        .collect(Collectors.toMap(Training::getId, Function.identity(), (a, b) -> a));

        LocalDate today = LocalDate.now();
        List<AthleteCompliance> rows = athletes.stream()
                .map(a -> compute(a.id(), a.displayName() != null ? a.displayName() : a.alias(),
                        a.profilePicture(), byAthlete.getOrDefault(a.id(), List.of()), trainingsById, today))
                .sorted(Comparator.comparing(AthleteCompliance::displayName,
                        Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)))
                .toList();
        return new WeeklyComplianceResponse(weekStart, weekEnd, rows);
    }

    /** Pure aggregation of one athlete's week, exposed for unit tests. */
    static AthleteCompliance compute(String athleteId, String displayName, String profilePicture,
                                     List<ScheduledWorkout> workouts, Map<String, Training> trainingsById,
                                     LocalDate today) {
        int plannedDuration = 0, plannedTss = 0;
        int completed = 0, completedDuration = 0, completedTss = 0;
        int skipped = 0, missed = 0, pending = 0, due = 0;

        for (ScheduledWorkout sw : workouts) {
            Optional<Training> training = Optional.ofNullable(sw.getTrainingId()).map(trainingsById::get);
            int duration = training.map(Training::getEstimatedDurationSeconds).orElse(0);
            int estimatedTss = training.map(Training::getEstimatedTss).orElse(0);
            plannedDuration += duration;
            plannedTss += estimatedTss;

            ScheduleStatus status = Optional.ofNullable(sw.getStatus()).orElse(ScheduleStatus.PENDING);
            switch (status) {
                case COMPLETED -> {
                    completed++;
                    completedDuration += duration;
                    completedTss += Optional.ofNullable(sw.getTss()).orElse(estimatedTss);
                    due++;
                }
                case SKIPPED -> { skipped++; due++; }
                case MISSED -> { missed++; due++; }
                case PENDING -> {
                    pending++;
                    if (sw.getScheduledDate() != null && sw.getScheduledDate().isBefore(today)) due++;
                }
            }
        }
        Integer compliance = due == 0 ? null : (int) Math.round(100.0 * completed / due);
        return new AthleteCompliance(athleteId, displayName, profilePicture, workouts.size(),
                plannedDuration, plannedTss, completed, completedDuration, completedTss,
                skipped, missed, pending, due, compliance);
    }
}
