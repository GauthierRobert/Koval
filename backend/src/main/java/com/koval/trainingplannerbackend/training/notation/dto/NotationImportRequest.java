package com.koval.trainingplannerbackend.training.notation.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * A batch or plan text to preview or import. {@code groupIds} (coach only) shares the created
 * workouts with these coach groups.
 */
public record NotationImportRequest(@NotBlank @Size(max = 100_000) String text, List<String> groupIds) {
}
