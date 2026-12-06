package com.koval.trainingplannerbackend.pacing.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.koval.trainingplannerbackend.pacing.PacingPlan;

import java.time.Instant;

/**
 * A saved pacing plan. In list responses {@code plan} carries only the summaries (segments and route
 * coordinates are left out); {@code GET /api/pacing/plans/{id}} returns the full plan.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record SavedPacingPlanDto(
        String id,
        String label,
        String raceId,
        String goalId,
        String discipline,
        AthleteProfile athleteProfile,
        int bikeLoops,
        int runLoops,
        PacingPlanResponse plan,
        Instant createdAt
) {
    public static SavedPacingPlanDto from(PacingPlan entity) {
        return new SavedPacingPlanDto(entity.getId(), entity.getLabel(), entity.getRaceId(), entity.getGoalId(),
                entity.getDiscipline(), entity.getAthleteProfile(), entity.getBikeLoops(), entity.getRunLoops(),
                entity.getPlan(), entity.getCreatedAt());
    }
}
