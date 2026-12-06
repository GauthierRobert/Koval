package com.koval.trainingplannerbackend.wellness.dto;

import java.time.LocalDate;
import java.util.List;

/**
 * Wellness trend as of a day.
 *
 * @param latest             most recent entry in the 28 days ending on {@code asOf}, or null
 * @param last7              averages over the 7 days ending on {@code asOf}
 * @param last28             averages over the 28 days ending on {@code asOf}
 * @param hrvBaseline        mean HRV of the 7 days before the latest entry (needs 3 values)
 * @param hrvDeviationPct    latest HRV vs baseline, in percent
 * @param restingHrBaseline  mean resting HR of the 7 days before the latest entry (needs 3 values)
 * @param restingHrDeviation latest resting HR minus baseline, in bpm
 * @param signal             GOOD, CAUTION or LOW; null when no deviation can be computed
 * @param entries            the entries of the 28 days, oldest first
 */
public record WellnessTrendResponse(
        LocalDate asOf,
        WellnessEntryResponse latest,
        WellnessAverages last7,
        WellnessAverages last28,
        Double hrvBaseline,
        Double hrvDeviationPct,
        Double restingHrBaseline,
        Double restingHrDeviation,
        String signal,
        List<WellnessEntryResponse> entries
) {}
