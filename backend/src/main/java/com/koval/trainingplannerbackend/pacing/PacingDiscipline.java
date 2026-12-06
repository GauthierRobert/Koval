package com.koval.trainingplannerbackend.pacing;

import com.koval.trainingplannerbackend.config.exceptions.ValidationException;

/** Disciplines a pacing plan can cover, with the courses/thresholds each one needs. */
public enum PacingDiscipline {
    SWIM(false, false, true),
    BIKE(true, false, false),
    RUN(false, true, false),
    TRIATHLON(true, true, true);

    final boolean needsBike;
    final boolean needsRun;
    final boolean needsSwim;

    PacingDiscipline(boolean needsBike, boolean needsRun, boolean needsSwim) {
        this.needsBike = needsBike;
        this.needsRun = needsRun;
        this.needsSwim = needsSwim;
    }

    public static PacingDiscipline parse(String s) {
        if (s == null) throw invalid();
        try {
            return valueOf(s.toUpperCase());
        } catch (IllegalArgumentException e) {
            throw invalid();
        }
    }

    private static ValidationException invalid() {
        return new ValidationException("Discipline must be SWIM, BIKE, RUN, or TRIATHLON", "INVALID_DISCIPLINE");
    }
}
