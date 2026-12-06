package com.koval.trainingplannerbackend.plan;

/**
 * Analytics for a single week within a training plan, comparing
 * planned targets against actual execution.
 *
 * <p>{@code adherencePercent} is actual/target TSS capped at 100 (for progress bars);
 * {@code adherenceRawPercent} is the uncapped ratio, so overreaching (&gt; 100) stays visible.
 */
public record PlanWeekAnalytics(
        int weekNumber,
        String label,
        Integer targetTss,
        int actualTss,
        int workoutsCompleted,
        int workoutsTotal,
        double adherencePercent,
        double adherenceRawPercent
) {
    public static PlanWeekAnalytics of(int weekNumber, String label, Integer targetTss,
                                       int actualTss, int workoutsCompleted, int workoutsTotal) {
        double raw = rawAdherence(actualTss, targetTss == null ? 0 : targetTss);
        return new PlanWeekAnalytics(weekNumber, label, targetTss, actualTss, workoutsCompleted, workoutsTotal,
                Math.min(100.0, raw), raw);
    }

    static double rawAdherence(int actualTss, int targetTss) {
        return targetTss > 0 ? 100.0 * actualTss / targetTss : 0.0;
    }
}
