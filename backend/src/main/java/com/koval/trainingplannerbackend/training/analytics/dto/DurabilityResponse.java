package com.koval.trainingplannerbackend.training.analytics.dto;

import java.time.LocalDate;
import java.util.List;

/**
 * How much power holds up as work accumulates, over a range and month by month.
 *
 * @param levels       the range's levels (0, 1000, 2000, 3000 kJ), those reached by at least one ride
 * @param months       per-month levels, oldest first, months with rides only
 * @param pendingRides rides whose profile is still being computed
 */
public record DurabilityResponse(LocalDate from, LocalDate to, List<DurabilityLevel> levels,
                                 List<DurabilityMonth> months, int pendingRides) {}
