package com.koval.trainingplannerbackend.plan.notation;

import com.koval.trainingplannerbackend.training.notation.dto.ImportedTraining;

import java.util.List;

/** The DRAFT plan an import created and the new trainings it put in the library. */
public record PlanImportResponse(String planId, String title, String sport, int durationWeeks,
                                 int plannedWorkouts, List<ImportedTraining> trainings) {
}
