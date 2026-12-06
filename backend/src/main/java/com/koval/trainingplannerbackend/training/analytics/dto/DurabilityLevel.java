package com.koval.trainingplannerbackend.training.analytics.dto;

/**
 * Best efforts once a given amount of work was done.
 *
 * @param afterKj   work done before the effort, kJ (0 = fresh)
 * @param best5min  best 5-minute power after that work (W)
 * @param best20min best 20-minute power after that work (W)
 * @param rides     rides that reached that much work
 * @param drop5Pct  how much lower best5min is than the fresh one, in % (null for the fresh level)
 * @param drop20Pct same for best20min
 */
public record DurabilityLevel(int afterKj, Double best5min, Double best20min, int rides,
                              Double drop5Pct, Double drop20Pct) {}
