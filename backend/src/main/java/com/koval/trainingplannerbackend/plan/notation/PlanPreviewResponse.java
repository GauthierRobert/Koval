package com.koval.trainingplannerbackend.plan.notation;

import com.koval.trainingplannerbackend.training.notation.NotationLineError;
import com.koval.trainingplannerbackend.training.notation.dto.WorkoutPreview;

import java.util.List;

/**
 * What a plan import would create: the workouts (new ones and library references) and the weeks.
 * Nothing is created while {@code errors} is not empty.
 */
public record PlanPreviewResponse(String title, String sport, String startDate, int durationWeeks,
                                  List<WorkoutPreview> workouts, List<WeekPreview> weeks,
                                  List<NotationLineError> errors, boolean valid) {

    /** {@code estimatedTss} sums the estimated TSS of the week's workouts. */
    public record WeekPreview(int weekNumber, String label, Integer targetTss, int estimatedTss,
                              List<DayPreview> days) {
    }

    /** {@code workouts} are workout titles in order. */
    public record DayPreview(String dayOfWeek, List<String> workouts, String notes) {
    }
}
