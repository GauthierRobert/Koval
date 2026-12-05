package com.koval.trainingplannerbackend.training.running.dto;

import java.time.LocalDate;

/**
 * Median of the runs counted in the trend during one week (Monday start).
 *
 * @param efficiency    median efficiency factor (m/min per beat)
 * @param decouplingPct median decoupling, null when no run of the week had one
 * @param runs          number of runs counted
 */
public record AerobicWeek(LocalDate weekStart, double efficiency, Double decouplingPct, int runs) {
}
