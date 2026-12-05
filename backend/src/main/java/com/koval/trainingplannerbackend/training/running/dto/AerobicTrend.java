package com.koval.trainingplannerbackend.training.running.dto;

/**
 * Straight-line fit of efficiency over time across the counted runs.
 *
 * @param startEfficiency fitted efficiency on the first counted run's day
 * @param endEfficiency   fitted efficiency on the last counted run's day
 * @param changePct       change between the two, in % (positive = more efficient)
 * @param spanDays        days between the first and last counted run
 * @param runs            runs the line was fitted on
 */
public record AerobicTrend(double startEfficiency, double endEfficiency, double changePct, int spanDays,
                           int runs) {
}
