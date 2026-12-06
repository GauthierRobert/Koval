package com.koval.trainingplannerbackend.wellness;

import com.koval.trainingplannerbackend.wellness.dto.WellnessAverages;
import com.koval.trainingplannerbackend.wellness.dto.WellnessEntryResponse;
import com.koval.trainingplannerbackend.wellness.dto.WellnessTrendResponse;

import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.OptionalDouble;
import java.util.function.Function;

/**
 * Pure wellness trend math: window averages, 7-day HRV / resting-HR baselines and a readiness
 * signal. The baseline is the mean of the 7 days before the latest entry (that entry excluded),
 * and needs at least {@value #MIN_BASELINE_VALUES} values.
 *
 * <p>Signal: LOW when HRV is 15 % or more under baseline or resting HR 7+ bpm over it,
 * CAUTION from 7 % / 4 bpm, GOOD otherwise.
 */
public final class WellnessTrendCalculator {

    public static final String SIGNAL_GOOD = "GOOD";
    public static final String SIGNAL_CAUTION = "CAUTION";
    public static final String SIGNAL_LOW = "LOW";

    static final int MIN_BASELINE_VALUES = 3;
    static final int BASELINE_DAYS = 7;
    static final int TREND_DAYS = 28;

    private WellnessTrendCalculator() {}

    /**
     * @param entries entries of the {@value #TREND_DAYS} days ending on {@code asOf}, any order
     */
    public static WellnessTrendResponse compute(List<WellnessEntry> entries, LocalDate asOf) {
        List<WellnessEntry> window = entries.stream()
                .filter(e -> e.getDate() != null && !e.getDate().isAfter(asOf)
                        && e.getDate().isAfter(asOf.minusDays(TREND_DAYS)))
                .sorted(Comparator.comparing(WellnessEntry::getDate))
                .toList();

        WellnessEntry latest = window.isEmpty() ? null : window.getLast();
        List<WellnessEntry> last7 = window.stream()
                .filter(e -> e.getDate().isAfter(asOf.minusDays(BASELINE_DAYS))).toList();

        Double hrvBaseline = null;
        Double rhrBaseline = null;
        Double hrvDeviationPct = null;
        Double rhrDeviation = null;
        if (latest != null) {
            List<WellnessEntry> before = window.stream()
                    .filter(e -> e.getDate().isBefore(latest.getDate())
                            && !e.getDate().isBefore(latest.getDate().minusDays(BASELINE_DAYS)))
                    .toList();
            hrvBaseline = baseline(before, WellnessEntry::getHrvRmssd);
            rhrBaseline = baseline(before, e -> e.getRestingHr() == null ? null : e.getRestingHr().doubleValue());
            if (hrvBaseline != null && latest.getHrvRmssd() != null) {
                hrvDeviationPct = round1((latest.getHrvRmssd() - hrvBaseline) / hrvBaseline * 100.0);
            }
            if (rhrBaseline != null && latest.getRestingHr() != null) {
                rhrDeviation = round1(latest.getRestingHr() - rhrBaseline);
            }
        }

        return new WellnessTrendResponse(
                asOf,
                latest == null ? null : WellnessEntryResponse.from(latest),
                averages(last7),
                averages(window),
                hrvBaseline == null ? null : round1(hrvBaseline),
                hrvDeviationPct,
                rhrBaseline == null ? null : round1(rhrBaseline),
                rhrDeviation,
                signal(hrvDeviationPct, rhrDeviation),
                window.stream().map(WellnessEntryResponse::from).toList());
    }

    /** GOOD / CAUTION / LOW from the deviations; null when neither is known. */
    public static String signal(Double hrvDeviationPct, Double restingHrDeviation) {
        if (hrvDeviationPct == null && restingHrDeviation == null) return null;
        double hrv = hrvDeviationPct == null ? 0 : hrvDeviationPct;
        double rhr = restingHrDeviation == null ? 0 : restingHrDeviation;
        if (hrv <= -15 || rhr >= 7) return SIGNAL_LOW;
        if (hrv <= -7 || rhr >= 4) return SIGNAL_CAUTION;
        return SIGNAL_GOOD;
    }

    static WellnessAverages averages(List<WellnessEntry> entries) {
        return new WellnessAverages(
                entries.size(),
                mean(entries, WellnessEntry::getHrvRmssd),
                mean(entries, e -> toDouble(e.getRestingHr())),
                mean(entries, WellnessEntry::getSleepHours),
                mean(entries, e -> toDouble(e.getSleepQuality())),
                mean(entries, e -> toDouble(e.getFatigue())),
                mean(entries, e -> toDouble(e.getSoreness())),
                mean(entries, e -> toDouble(e.getStress())),
                mean(entries, e -> toDouble(e.getMood())));
    }

    private static Double baseline(List<WellnessEntry> entries, Function<WellnessEntry, Double> field) {
        long count = entries.stream().map(field).filter(Objects::nonNull).count();
        if (count < MIN_BASELINE_VALUES) return null;
        return rawMean(entries, field);
    }

    private static Double mean(List<WellnessEntry> entries, Function<WellnessEntry, Double> field) {
        Double m = rawMean(entries, field);
        return m == null ? null : round1(m);
    }

    private static Double rawMean(List<WellnessEntry> entries, Function<WellnessEntry, Double> field) {
        OptionalDouble avg = entries.stream().map(field).filter(Objects::nonNull)
                .mapToDouble(Double::doubleValue).average();
        return avg.isPresent() ? avg.getAsDouble() : null;
    }

    private static Double toDouble(Integer v) {
        return v == null ? null : v.doubleValue();
    }

    private static double round1(double v) {
        return Math.round(v * 10.0) / 10.0;
    }
}
