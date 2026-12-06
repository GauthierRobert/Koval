package com.koval.trainingplannerbackend.training.analytics;

import com.koval.trainingplannerbackend.config.exceptions.ValidationException;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

/** Date-range checks shared by the cross-session analytics endpoints. */
final class AnalyticsRange {

    /** Longest range one request may read: about three years of sessions. */
    static final int MAX_DAYS = 1100;

    private AnalyticsRange() {}

    static void validate(LocalDate from, LocalDate to) {
        if (from == null || to == null || from.isAfter(to)) {
            throw new ValidationException("'from' must be on or before 'to'", "INVALID_DATE_RANGE");
        }
        if (ChronoUnit.DAYS.between(from, to) > MAX_DAYS) {
            throw new ValidationException("The range may span at most " + MAX_DAYS + " days", "DATE_RANGE_TOO_LONG");
        }
    }
}
