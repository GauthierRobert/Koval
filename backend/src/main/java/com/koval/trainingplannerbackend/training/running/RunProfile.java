package com.koval.trainingplannerbackend.training.running;

import java.util.Map;

/**
 * What one run's FIT file says about the runner, computed once and stored on the session.
 * A profile with an empty curve and null metrics marks a run whose file holds no usable data,
 * so the file is not parsed again.
 *
 * @param version         {@link #CURRENT_VERSION} at computation; older profiles are recomputed
 * @param paceCurve       best average speed (m/s) per duration in seconds, over moving time
 * @param steadySeconds   moving seconds between the warm-up and the cool-down with heart rate
 * @param avgSpeed        mean speed over that steady part (m/s)
 * @param avgHeartRate    mean heart rate over that steady part (bpm)
 * @param efficiency      efficiency factor: meters per minute per heartbeat over the steady part
 * @param decouplingPct   loss of grade-adjusted efficiency from the first to the second half, in %
 *                        (needs 20 min)
 * @param maxHeartRate    highest 30-second average heart rate (spike-proof maximum)
 * @param paceVariability coefficient of variation of 1-minute speeds over the steady part (0–1)
 * @param climbPerKm      ascent in meters per kilometer
 * @param heartRateHistogram seconds of moving time per beat per minute (cleaned heart rate)
 */
public record RunProfile(int version,
                         Map<Integer, Double> paceCurve,
                         Integer steadySeconds,
                         Double avgSpeed,
                         Double avgHeartRate,
                         Double efficiency,
                         Double decouplingPct,
                         Integer maxHeartRate,
                         Double paceVariability,
                         Double climbPerKm,
                         Map<Integer, Integer> heartRateHistogram) {

    /**
     * 2: steady part without stops and cool-down, cleaned heart rate, grade-adjusted decoupling.
     * 3: heart-rate histogram for the intensity distribution.
     */
    public static final int CURRENT_VERSION = 3;

    static RunProfile noData() {
        return new RunProfile(CURRENT_VERSION, Map.of(), null, null, null, null, null, null, null, null, Map.of());
    }

    public boolean isCurrent() {
        return version >= CURRENT_VERSION;
    }
}
