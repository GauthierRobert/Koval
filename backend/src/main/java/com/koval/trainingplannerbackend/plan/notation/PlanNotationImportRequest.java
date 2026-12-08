package com.koval.trainingplannerbackend.plan.notation;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * A plan text to create. {@code groupIds} (coach only) shares the created workouts with these coach
 * groups; {@code goalId} (optional) links the plan to one of the caller's goals.
 */
public record PlanNotationImportRequest(@NotBlank @Size(max = 100_000) String text, List<String> groupIds,
                                        @Size(max = 64) String goalId) {
}
