package com.koval.trainingplannerbackend.training.notation.dto;

import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.notation.WorkoutDraft;

/** One workout of a batch or plan as it will be created. {@code key} names a plan alias or library entry. */
public record WorkoutPreview(int line, String key, String title, String sport, String trainingType,
                             Integer durationSeconds, Integer distanceMeters, Integer estimatedTss,
                             boolean existing) {

    public static WorkoutPreview of(WorkoutDraft draft, String key, Training estimated) {
        return new WorkoutPreview(draft.line(), key, draft.title(), draft.sport().name(),
                draft.trainingType() != null ? draft.trainingType().name() : null,
                estimated.getEstimatedDurationSeconds(), estimated.getEstimatedDistance(),
                estimated.getEstimatedTss(), false);
    }

    /** A workout already in the library, referenced with {@code lib:"Title"}. */
    public static WorkoutPreview existing(int line, String key, Training t) {
        return new WorkoutPreview(line, key, t.getTitle(),
                t.getSportType() != null ? t.getSportType().name() : null,
                t.getTrainingType() != null ? t.getTrainingType().name() : null,
                t.getEstimatedDurationSeconds(), t.getEstimatedDistance(), t.getEstimatedTss(), true);
    }
}
