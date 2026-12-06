package com.koval.trainingplannerbackend.training.analytics.dto;

import java.time.LocalDate;
import java.util.List;

/**
 * Monthly critical power and W′ over a range.
 *
 * @param windowDays     length of the efforts window behind each point
 * @param months         one point per month of the range, oldest first
 * @param pendingRides   rides whose power curve is still being computed
 */
public record CriticalPowerHistoryResponse(LocalDate from, LocalDate to, int windowDays,
                                           List<CriticalPowerPoint> months, int pendingRides) {}
