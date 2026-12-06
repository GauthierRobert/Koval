package com.koval.trainingplannerbackend.plan;

public record PlanProgress(
        String planId,
        int totalWorkouts,
        int completedWorkouts,
        int skippedWorkouts,
        int pendingWorkouts,
        int missedWorkouts,
        int completionPercent,
        int currentWeek
) {
    public static PlanProgress of(String planId, int completed, int skipped, int pending, int missed,
                                  int currentWeek) {
        int total = completed + skipped + pending + missed;
        int percent = total > 0 ? (int) Math.round(100.0 * completed / total) : 0;
        return new PlanProgress(planId, total, completed, skipped, pending, missed, percent, currentWeek);
    }
}
