package com.koval.trainingplannerbackend.plan;

import java.util.List;

/**
 * Aggregated analytics for a training plan: overall completion,
 * TSS adherence, and per-week breakdown.
 *
 * <p>{@code overallAdherencePercent} is capped at 100 (display); {@code overallAdherenceRawPercent}
 * is the uncapped actual/target TSS ratio. {@code athleteId} is the athlete the figures are scoped
 * to, or null when they aggregate every athlete of the plan.
 */
public record PlanAnalytics(
        String planId,
        String planTitle,
        PlanStatus status,
        int currentWeek,
        int totalWeeks,
        int overallCompletionPercent,
        double overallAdherencePercent,
        double overallAdherenceRawPercent,
        int totalTargetTss,
        int totalActualTss,
        List<PlanWeekAnalytics> weeklyBreakdown,
        String athleteId
) {}
