package com.koval.trainingplannerbackend.training.notation.dto;

import com.koval.trainingplannerbackend.training.notation.NotationLineError;

import java.util.List;

/** What a batch import would create. Nothing is created while {@code errors} is not empty. */
public record BatchPreviewResponse(List<WorkoutPreview> workouts, List<NotationLineError> errors, boolean valid) {
}
