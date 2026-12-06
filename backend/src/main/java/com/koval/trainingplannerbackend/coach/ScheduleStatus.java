package com.koval.trainingplannerbackend.coach;

public enum ScheduleStatus {
    PENDING,
    COMPLETED,
    SKIPPED,
    /**
     * Set by {@link MissedWorkoutJob} on PENDING workouts whose date has passed without a
     * completion or a skip. A later completion or session link still turns it into COMPLETED.
     */
    MISSED;

    /** True for statuses an athlete can still complete, reschedule or link a session to. */
    public boolean isOpen() {
        return this == PENDING || this == MISSED;
    }
}
