package com.koval.trainingplannerbackend.training.analytics.dto;

import com.koval.trainingplannerbackend.training.analytics.IntensityBasis;

import java.time.LocalDate;
import java.util.List;

/**
 * Weekly time in three intensity zones over a range.
 *
 * @param lowerBoundPct             Z1/Z2 boundary, % of the threshold (FTP or LTHR)
 * @param upperBoundPct             Z2/Z3 boundary, % of the threshold
 * @param total                     the whole range
 * @param weeks                     one entry per week with data, oldest first
 * @param sessionsWithoutData       sessions in the range with no usable stream for this basis
 * @param sessionsWithoutThreshold  sessions skipped because the athlete had no FTP / LTHR then
 * @param pendingRides              rides (and runs, heart-rate basis) whose profile is still being computed
 */
public record IntensityDistributionResponse(LocalDate from, LocalDate to, IntensityBasis basis,
                                            int lowerBoundPct, int upperBoundPct, IntensityZones total,
                                            List<IntensityZones> weeks, int sessionsWithoutData,
                                            int sessionsWithoutThreshold, int pendingRides) {}
