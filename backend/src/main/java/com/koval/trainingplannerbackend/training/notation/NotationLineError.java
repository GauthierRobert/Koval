package com.koval.trainingplannerbackend.training.notation;

/** A problem on one line of a batch or plan text. {@code line} is 1-based; 0 means the whole text. */
public record NotationLineError(int line, String message) {
}
