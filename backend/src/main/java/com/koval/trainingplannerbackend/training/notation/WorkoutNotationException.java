package com.koval.trainingplannerbackend.training.notation;

/** Invalid workout notation. {@link #position()} is the offset in the notation, or -1 when unknown. */
public class WorkoutNotationException extends RuntimeException {

    private final int position;

    public WorkoutNotationException(String message, int position) {
        super(message);
        this.position = position;
    }

    public int position() {
        return position;
    }
}
