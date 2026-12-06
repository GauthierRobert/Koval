package com.koval.trainingplannerbackend.wellness;

import com.koval.trainingplannerbackend.wellness.dto.WellnessTrendResponse;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class WellnessTrendCalculatorTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 12, 6);

    private static WellnessEntry entry(LocalDate date, Double hrv, Integer rhr, Integer fatigue) {
        WellnessEntry e = new WellnessEntry();
        e.setDate(date);
        e.setHrvRmssd(hrv);
        e.setRestingHr(rhr);
        e.setFatigue(fatigue);
        return e;
    }

    @Test
    void compute_givenNoEntries_returnsEmptyTrendWithoutSignal() {
        WellnessTrendResponse trend = WellnessTrendCalculator.compute(List.of(), TODAY);

        assertThat(trend.latest()).isNull();
        assertThat(trend.last7().entries()).isZero();
        assertThat(trend.last7().hrvRmssd()).isNull();
        assertThat(trend.signal()).isNull();
        assertThat(trend.entries()).isEmpty();
    }

    @Test
    void compute_givenStableWeekThenHrvDrop_flagsLowAgainstBaseline() {
        List<WellnessEntry> entries = new ArrayList<>();
        for (int d = 7; d >= 1; d--) entries.add(entry(TODAY.minusDays(d), 60.0, 50, 2));
        entries.add(entry(TODAY, 48.0, 52, 4));

        WellnessTrendResponse trend = WellnessTrendCalculator.compute(entries, TODAY);

        assertThat(trend.latest().date()).isEqualTo(TODAY);
        assertThat(trend.hrvBaseline()).isEqualTo(60.0);
        assertThat(trend.hrvDeviationPct()).isEqualTo(-20.0);
        assertThat(trend.restingHrBaseline()).isEqualTo(50.0);
        assertThat(trend.restingHrDeviation()).isEqualTo(2.0);
        assertThat(trend.signal()).isEqualTo(WellnessTrendCalculator.SIGNAL_LOW);
        // last 7 days = today + 6 previous days
        assertThat(trend.last7().entries()).isEqualTo(7);
        assertThat(trend.last28().entries()).isEqualTo(8);
        assertThat(trend.entries()).hasSize(8);
        assertThat(trend.entries().getFirst().date()).isEqualTo(TODAY.minusDays(7));
    }

    @Test
    void compute_givenTooFewBaselineValues_hasNoDeviation() {
        List<WellnessEntry> entries = List.of(
                entry(TODAY.minusDays(2), 60.0, 50, null),
                entry(TODAY.minusDays(1), 62.0, 51, null),
                entry(TODAY, 40.0, 60, null));

        WellnessTrendResponse trend = WellnessTrendCalculator.compute(entries, TODAY);

        assertThat(trend.hrvBaseline()).isNull();
        assertThat(trend.hrvDeviationPct()).isNull();
        assertThat(trend.signal()).isNull();
        assertThat(trend.last7().hrvRmssd()).isEqualTo(54.0);
    }

    @Test
    void compute_ignoresEntriesOutsideThe28DayWindow() {
        List<WellnessEntry> entries = List.of(
                entry(TODAY.minusDays(28), 99.0, 40, null),
                entry(TODAY.plusDays(1), 99.0, 40, null),
                entry(TODAY.minusDays(3), 60.0, 50, null));

        WellnessTrendResponse trend = WellnessTrendCalculator.compute(entries, TODAY);

        assertThat(trend.last28().entries()).isEqualTo(1);
        assertThat(trend.latest().date()).isEqualTo(TODAY.minusDays(3));
    }

    @Test
    void signal_thresholds() {
        assertThat(WellnessTrendCalculator.signal(null, null)).isNull();
        assertThat(WellnessTrendCalculator.signal(2.0, 0.0)).isEqualTo("GOOD");
        assertThat(WellnessTrendCalculator.signal(-8.0, null)).isEqualTo("CAUTION");
        assertThat(WellnessTrendCalculator.signal(null, 4.0)).isEqualTo("CAUTION");
        assertThat(WellnessTrendCalculator.signal(-15.0, 0.0)).isEqualTo("LOW");
        assertThat(WellnessTrendCalculator.signal(5.0, 7.0)).isEqualTo("LOW");
    }
}
