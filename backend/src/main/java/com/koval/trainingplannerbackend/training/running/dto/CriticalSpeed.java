package com.koval.trainingplannerbackend.training.running.dto;

import java.util.List;

/**
 * Critical speed model fitted on best efforts: distance = CS × time + D′.
 *
 * @param speedMps          critical speed (m/s), the pace that can be held for a long time
 * @param paceSecondsPerKm  the same as a pace, close to threshold pace
 * @param dPrimeMeters      D′: distance that can be run above critical speed before tiring
 * @param durationsUsed     effort durations (seconds) the line was fitted on
 * @param r2                goodness of fit, 0–1
 */
public record CriticalSpeed(double speedMps, int paceSecondsPerKm, int dPrimeMeters,
                            List<Integer> durationsUsed, double r2) {
}
