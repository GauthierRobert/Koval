package com.koval.trainingplannerbackend.training.cycling;

import java.util.List;
import java.util.Map;

/**
 * What one ride's FIT file says about the rider, computed once and stored on the session so
 * that trends across many rides are plain reads. A profile whose {@code movingSeconds} is 0 marks
 * a ride whose file holds no usable data, so the file is not parsed again.
 *
 * @param version            {@link #CURRENT_VERSION} at computation; older profiles are recomputed
 * @param movingSeconds      seconds of moving time (stops left out)
 * @param workKj             total mechanical work in kJ (null without power)
 * @param avgPower           mean power over moving time, coasting included (W)
 * @param normalizedPower    Coggan Normalized Power (W)
 * @param variabilityIndex   NP ÷ average power
 * @param avgHeartRate       mean heart rate over the seconds with a reading (bpm)
 * @param maxHeartRate       highest 30-second mean heart rate (bpm)
 * @param efficiencyFactor   NP ÷ average heart rate over the seconds carrying both (W/bpm);
 *                           needs 20 min of both
 * @param decouplingPct      Pw:HR decoupling of the steady part (warm-up and cool-down left out),
 *                           in %: loss of NP per heartbeat from the first half to the second
 * @param powerHistogram     seconds per 10 W band, keyed by the band's lower bound in watts
 * @param heartRateHistogram seconds per beat per minute, keyed by bpm
 * @param durability         best 5 and 20 minute power once a given amount of work was done
 */
public record RideProfile(int version,
                          int movingSeconds,
                          Double workKj,
                          Double avgPower,
                          Double normalizedPower,
                          Double variabilityIndex,
                          Double avgHeartRate,
                          Integer maxHeartRate,
                          Double efficiencyFactor,
                          Double decouplingPct,
                          Map<Integer, Integer> powerHistogram,
                          Map<Integer, Integer> heartRateHistogram,
                          List<DurabilityPoint> durability) {

    public static final int CURRENT_VERSION = 1;
    /** Width of a {@link #powerHistogram} band, in watts. */
    public static final int POWER_BAND_WATTS = 10;

    /**
     * Best efforts after a given amount of work.
     *
     * @param afterKj  work done before the effort starts, in kJ (0 = fresh, anywhere in the ride)
     * @param best5min best 5-minute mean power starting after that work (W), null when the rest of
     *                 the ride is shorter
     * @param best20min best 20-minute mean power starting after that work (W)
     */
    public record DurabilityPoint(int afterKj, Double best5min, Double best20min) {}

    static RideProfile noData() {
        return new RideProfile(CURRENT_VERSION, 0, null, null, null, null, null, null, null, null,
                Map.of(), Map.of(), List.of());
    }

    public boolean isCurrent() {
        return version == CURRENT_VERSION;
    }

    public boolean hasData() {
        return movingSeconds > 0;
    }

    /** The point for {@code afterKj}, if the ride reached that much work. */
    public DurabilityPoint durabilityAt(int afterKj) {
        if (durability == null) return null;
        return durability.stream().filter(p -> p.afterKj() == afterKj).findFirst().orElse(null);
    }
}
