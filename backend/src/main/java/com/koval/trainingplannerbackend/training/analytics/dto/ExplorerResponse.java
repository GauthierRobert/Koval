package com.koval.trainingplannerbackend.training.analytics.dto;

import java.time.LocalDate;
import java.util.List;

/**
 * The caller's sessions of a range with every explorer metric, oldest first.
 *
 * @param metrics      the metric keys the explorer knows, in display order
 * @param pendingRides rides and runs whose profile is still being computed; their metrics will follow
 */
public record ExplorerResponse(LocalDate from, LocalDate to, List<String> metrics,
                               List<ExplorerSession> sessions, int pendingRides) {}
