package com.koval.trainingplannerbackend.config;

import com.koval.trainingplannerbackend.config.exceptions.ValidationException;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

/**
 * Bounds client-supplied date ranges on list endpoints (calendar, schedule), so one request
 * cannot ask for years of documents. Violations surface as {@code 400} through the global
 * exception handler.
 */
public final class DateRangeGuard {

    /** Widest range a calendar-style endpoint serves: a year plus a month of margin either side. */
    public static final int MAX_RANGE_DAYS = 400;

    private DateRangeGuard() {
    }

    /**
     * Rejects a range whose end precedes its start or that spans more than {@code maxDays}
     * days (both ends included).
     */
    public static void requireValidRange(LocalDate start, LocalDate end, int maxDays) {
        if (start == null || end == null) {
            throw new ValidationException("Both start and end dates are required", "INVALID_DATE_RANGE");
        }
        if (end.isBefore(start)) {
            throw new ValidationException("End date must not be before start date", "INVALID_DATE_RANGE");
        }
        if (ChronoUnit.DAYS.between(start, end) + 1 > maxDays) {
            throw new ValidationException("Date range cannot exceed " + maxDays + " days", "DATE_RANGE_TOO_LARGE");
        }
    }

    /** {@link #requireValidRange(LocalDate, LocalDate, int)} with {@link #MAX_RANGE_DAYS}. */
    public static void requireValidRange(LocalDate start, LocalDate end) {
        requireValidRange(start, end, MAX_RANGE_DAYS);
    }
}
