package com.koval.trainingplannerbackend.training.notation.dto;

import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.model.WorkoutElement;

import java.util.List;

/**
 * The blocks read from a notation and their estimated load, or {@code error} when the notation is
 * invalid (returned with status 200: invalid text is the normal state while someone is typing).
 */
public record NotationParseResponse(List<WorkoutElement> blocks, Integer estimatedDurationSeconds,
                                    Integer estimatedDistance, Integer estimatedTss, Double estimatedIf,
                                    NotationError error) {

    /** {@code position} is the 0-based offset of the problem in the notation, or -1. */
    public record NotationError(String message, int position) {
    }

    public static NotationParseResponse of(Training estimated) {
        return new NotationParseResponse(estimated.getBlocks(), estimated.getEstimatedDurationSeconds(),
                estimated.getEstimatedDistance(), estimated.getEstimatedTss(), estimated.getEstimatedIf(), null);
    }

    public static NotationParseResponse failure(String message, int position) {
        return new NotationParseResponse(List.of(), null, null, null, null, new NotationError(message, position));
    }
}
