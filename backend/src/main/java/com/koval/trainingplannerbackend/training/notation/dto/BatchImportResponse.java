package com.koval.trainingplannerbackend.training.notation.dto;

import java.util.List;

/** The trainings a batch import created, in line order. */
public record BatchImportResponse(List<ImportedTraining> trainings) {
}
