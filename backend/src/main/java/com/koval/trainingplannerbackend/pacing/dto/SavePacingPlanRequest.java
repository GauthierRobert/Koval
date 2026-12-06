package com.koval.trainingplannerbackend.pacing.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Body of {@code POST /api/pacing/plans}: a plan returned by a generate call plus the inputs behind it. */
public record SavePacingPlanRequest(
        @NotBlank @Size(max = 120) String label,
        String raceId,
        String goalId,
        @NotBlank String discipline,
        AthleteProfile athleteProfile,
        @Min(1) @Max(100) Integer bikeLoops,
        @Min(1) @Max(100) Integer runLoops,
        @NotNull PacingPlanResponse plan
) {}
