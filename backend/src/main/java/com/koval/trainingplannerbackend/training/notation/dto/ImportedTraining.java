package com.koval.trainingplannerbackend.training.notation.dto;

import com.koval.trainingplannerbackend.training.model.Training;

/** A training created by an import. */
public record ImportedTraining(String id, String title, String sport, Integer durationSeconds, Integer estimatedTss) {

    public static ImportedTraining from(Training t) {
        return new ImportedTraining(t.getId(), t.getTitle(),
                t.getSportType() != null ? t.getSportType().name() : null,
                t.getEstimatedDurationSeconds(), t.getEstimatedTss());
    }
}
