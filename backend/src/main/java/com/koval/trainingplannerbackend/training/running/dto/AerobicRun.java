package com.koval.trainingplannerbackend.training.running.dto;

import java.time.LocalDate;

/**
 * One run as seen by the aerobic trend.
 *
 * @param steadySeconds  seconds after the warm-up with speed and heart rate
 * @param speedMps       mean speed over that steady part
 * @param efficiency     meters per minute per heartbeat over the steady part
 * @param decouplingPct  efficiency lost from the first to the second half, in %
 * @param included       true when the run counts in the trend (steady, easy, flat enough)
 * @param exclusion      why it does not: NO_DATA, NO_HEART_RATE, TOO_SHORT, TOO_HARD, UNSTEADY, HILLY
 */
public record AerobicRun(String sessionId, String title, LocalDate date, Integer steadySeconds,
                         Double distanceMeters, Integer avgHeartRate, Double speedMps, Double efficiency,
                         Double decouplingPct, boolean included, String exclusion) {
}
