package com.koval.trainingplannerbackend.config;

import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class DateRangeGuardTest {

    private static final LocalDate START = LocalDate.of(2026, 1, 1);

    @Test
    void acceptsRangeUpToTheLimitInclusive() {
        assertThatCode(() -> DateRangeGuard.requireValidRange(START, START.plusDays(399))).doesNotThrowAnyException();
        assertThatCode(() -> DateRangeGuard.requireValidRange(START, START)).doesNotThrowAnyException();
    }

    @Test
    void rejectsRangeOverTheLimit() {
        assertThatThrownBy(() -> DateRangeGuard.requireValidRange(START, START.plusDays(400)))
                .isInstanceOf(ValidationException.class)
                .hasFieldOrPropertyWithValue("code", "DATE_RANGE_TOO_LARGE");
    }

    @Test
    void rejectsReversedOrMissingBounds() {
        assertThatThrownBy(() -> DateRangeGuard.requireValidRange(START, START.minusDays(1)))
                .hasFieldOrPropertyWithValue("code", "INVALID_DATE_RANGE");
        assertThatThrownBy(() -> DateRangeGuard.requireValidRange(null, START))
                .hasFieldOrPropertyWithValue("code", "INVALID_DATE_RANGE");
    }
}
