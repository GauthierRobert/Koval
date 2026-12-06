package com.koval.trainingplannerbackend.training.history;

import com.koval.trainingplannerbackend.config.exceptions.ValidationException;

import java.util.Locale;

/**
 * Which sessions feed a Performance Management Chart: every sport (the athlete's overall load,
 * brick sessions included) or a single discipline.
 */
public enum PmcSport {
    ALL, CYCLING, RUNNING, SWIMMING;

    /** True when a session of {@code sportType} (null = cycling) counts for this filter. */
    public boolean includes(String sportType) {
        if (this == ALL) return true;
        return name().equals(sportType == null ? "CYCLING" : sportType);
    }

    /**
     * Parses a request value (case-insensitive); blank → {@link #ALL}.
     *
     * @throws ValidationException for an unknown value
     */
    public static PmcSport fromString(String value) {
        if (value == null || value.isBlank()) return ALL;
        try {
            return valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new ValidationException("sport must be ALL, CYCLING, RUNNING or SWIMMING", "INVALID_PMC_SPORT");
        }
    }
}
