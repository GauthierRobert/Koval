package com.koval.trainingplannerbackend.training.running.dto;

import java.time.LocalDate;
import java.util.List;

/**
 * Aerobic efficiency of steady easy runs over a period.
 *
 * @param maxHeartRate         highest 30 s heart rate seen in runs over the period and the 120 days before
 * @param heartRateCeiling     runs averaging above it (85 % of that maximum) are too hard to compare
 * @param runs                 every run of the period, counted or not, oldest first
 * @param weeks                weekly medians of the counted runs
 * @param trend                efficiency trend; null with fewer than 4 counted runs over 2 weeks
 * @param typicalDecouplingPct median decoupling of the counted runs, null if none had one
 */
public record AerobicTrendResponse(LocalDate from, LocalDate to, Integer maxHeartRate, Integer heartRateCeiling,
                                   List<AerobicRun> runs, List<AerobicWeek> weeks, AerobicTrend trend,
                                   Double typicalDecouplingPct) {
}
