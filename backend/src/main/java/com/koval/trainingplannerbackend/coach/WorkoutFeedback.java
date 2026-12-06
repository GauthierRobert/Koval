package com.koval.trainingplannerbackend.coach;

import java.time.LocalDateTime;

/**
 * Athlete feedback on a scheduled workout, embedded in {@link ScheduledWorkout}: how it felt
 * (1 = very bad … 5 = very good), an optional RPE (1–10) and a free comment. Written by the
 * athlete, read by their coaches.
 */
public record WorkoutFeedback(
        String comment,
        Integer feeling,
        Integer rpe,
        LocalDateTime updatedAt) {
}
