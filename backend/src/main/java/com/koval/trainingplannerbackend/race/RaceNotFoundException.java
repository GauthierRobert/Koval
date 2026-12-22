package com.koval.trainingplannerbackend.race;

import java.util.NoSuchElementException;

/**
 * A race (or one of its GPX courses) that does not exist. Answered with 404 by
 * {@code GlobalExceptionHandler}, so callers that do not handle it (pacing, briefing) never turn an
 * unknown id into a 500. It stays a {@link NoSuchElementException} for the callers that catch that.
 */
public class RaceNotFoundException extends NoSuchElementException {

    public RaceNotFoundException(String message) {
        super(message);
    }
}
