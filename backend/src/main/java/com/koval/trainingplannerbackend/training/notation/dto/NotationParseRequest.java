package com.koval.trainingplannerbackend.training.notation.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** One workout's notation to parse, e.g. {@code 10minW-5x(3min110%)r3min-10minC}. */
public record NotationParseRequest(@NotNull @Size(max = 5_000) String notation, String sportType) {
}
