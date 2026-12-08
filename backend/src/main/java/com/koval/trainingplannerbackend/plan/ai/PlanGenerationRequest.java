package com.koval.trainingplannerbackend.plan.ai;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.util.List;

/**
 * The athlete's answers to the "Generate a plan with AI" questionnaire. Only the sport, goal type,
 * start, duration, level, training days and sessions per week are required; everything else refines
 * the plan.
 *
 * @param goalType             RACE, FITNESS (raise FTP / threshold), BASE, COMEBACK or GENERAL
 * @param goalId               one of the caller's goals the plan prepares (optional): its details go to
 *                             the AI and the created plan is linked to it
 * @param trainingDays         MON..SUN
 * @param currentWeeklyHours   what the athlete trains now
 * @param availableWeeklyHours what the athlete can train during the plan
 * @param maxWeekdayMinutes    longest session possible on a weekday
 * @param focusAreas           free keys chosen in the questionnaire (CLIMBING, SPRINT, ...)
 * @param language             language of the plan texts, e.g. {@code en} or {@code fr}
 */
public record PlanGenerationRequest(
        @NotNull @Pattern(regexp = "CYCLING|RUNNING|SWIMMING|TRIATHLON") String sport,
        @NotNull @Pattern(regexp = "RACE|FITNESS|BASE|COMEBACK|GENERAL") String goalType,
        @Size(max = 64) String goalId,
        @Size(max = 300) String goal,
        @Size(max = 120) String raceName,
        LocalDate raceDate,
        @Size(max = 120) String raceDistance,
        @Size(max = 60) String targetTime,
        @NotNull LocalDate startDate,
        @Min(1) @Max(52) int durationWeeks,
        @NotNull @Pattern(regexp = "BEGINNER|INTERMEDIATE|ADVANCED|ELITE") String level,
        @Min(0) @Max(60) Integer yearsTraining,
        @DecimalMin("0") @DecimalMax("40") Double currentWeeklyHours,
        @DecimalMin("1") @DecimalMax("40") Double availableWeeklyHours,
        @NotEmpty @Size(max = 7) List<@Pattern(regexp = "MON|TUE|WED|THU|FRI|SAT|SUN") String> trainingDays,
        @Min(1) @Max(14) int sessionsPerWeek,
        @Pattern(regexp = "MON|TUE|WED|THU|FRI|SAT|SUN") String longSessionDay,
        @Min(20) @Max(600) Integer maxWeekdayMinutes,
        Boolean indoorTrainer,
        @Size(max = 10) List<@Size(max = 40) String> focusAreas,
        @Size(max = 600) String constraints,
        @Size(max = 600) String preferences,
        @Pattern(regexp = "[a-z]{2}") String language) {
}
