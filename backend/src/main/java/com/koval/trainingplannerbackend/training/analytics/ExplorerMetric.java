package com.koval.trainingplannerbackend.training.analytics;

import com.koval.trainingplannerbackend.training.cycling.RideProfile;
import com.koval.trainingplannerbackend.training.cycling.RideProfileService;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.running.RunProfile;

import java.util.Arrays;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;

/**
 * The per-session metrics the explorer can chart, each read from a stored field or profile.
 * This list is the whitelist: the explorer never evaluates anything a client names otherwise.
 * Units are SI (seconds, meters, m/s, watts, bpm); the client formats them.
 */
public enum ExplorerMetric {

    DURATION("duration", c -> positive((double) (c.session().getMovingTimeSeconds() != null
            ? c.session().getMovingTimeSeconds() : c.session().getTotalDurationSeconds()))),
    DISTANCE("distance", c -> positive(c.session().getTotalDistance())),
    TSS("tss", c -> positive(c.session().getTss())),
    INTENSITY_FACTOR("intensityFactor", c -> positive(c.session().getIntensityFactor())),
    AVG_HEART_RATE("avgHeartRate", c -> positive(c.session().getAvgHR())),
    MAX_HEART_RATE("maxHeartRate", c -> c.ride() != null ? toDouble(c.ride().maxHeartRate())
            : c.run() != null ? toDouble(c.run().maxHeartRate()) : null),
    AVG_POWER("avgPower", c -> positive(c.session().getAvgPower())),
    NORMALIZED_POWER("normalizedPower", c -> positive(c.session().getNormalizedPower())),
    AVG_CADENCE("avgCadence", c -> positive(c.session().getAvgCadence())),
    AVG_SPEED("avgSpeed", c -> positive(c.session().getAvgSpeed())),
    RPE("rpe", c -> toDouble(c.session().getRpe())),
    DECOUPLING("decoupling", c -> c.ride() != null ? c.ride().decouplingPct()
            : c.run() != null ? c.run().decouplingPct() : null),

    WORK_KJ("workKj", c -> c.ride() != null ? c.ride().workKj() : null),
    VARIABILITY_INDEX("variabilityIndex", c -> c.ride() != null ? c.ride().variabilityIndex() : null),
    EFFICIENCY_FACTOR("efficiencyFactor", c -> c.ride() != null ? c.ride().efficiencyFactor() : null),
    BEST_5_MIN("best5min", c -> curvePoint(c.session(), 300)),
    BEST_20_MIN("best20min", c -> curvePoint(c.session(), 1200)),
    BEST_60_MIN("best60min", c -> curvePoint(c.session(), 3600)),
    DURABILITY_1000("durability1000", c -> durability(c.ride(), 1000)),
    DURABILITY_2000("durability2000", c -> durability(c.ride(), 2000)),

    RUN_EFFICIENCY("runEfficiency", c -> c.run() != null ? c.run().efficiency() : null),
    PACE_VARIABILITY("paceVariability", c -> c.run() != null ? c.run().paceVariability() : null),
    CLIMB_PER_KM("climbPerKm", c -> c.run() != null ? c.run().climbPerKm() : null);

    /** One session with its stored profiles (null when absent). */
    public record Context(CompletedSession session, RideProfile ride, RunProfile run) {}

    private final String key;
    private final Function<Context, Double> reader;

    ExplorerMetric(String key, Function<Context, Double> reader) {
        this.key = key;
        this.reader = reader;
    }

    public String key() {
        return key;
    }

    public Double read(Context context) {
        Double v = reader.apply(context);
        return v == null || v.isNaN() || v.isInfinite() ? null : v;
    }

    public static Optional<ExplorerMetric> byKey(String key) {
        return Arrays.stream(values()).filter(m -> m.key.equals(key)).findFirst();
    }

    private static Double positive(Double v) {
        return v != null && v > 0 ? v : null;
    }

    private static Double toDouble(Integer v) {
        return v == null ? null : v.doubleValue();
    }

    private static Double curvePoint(CompletedSession session, int seconds) {
        if (!RideProfileService.isCycling(session)) return null;
        Map<Integer, Double> curve = session.getPowerCurve();
        return curve == null ? null : positive(curve.get(seconds));
    }

    /** Best 5 min after {@code afterKj} of work, as a % of the ride's fresh best 5 min. */
    private static Double durability(RideProfile ride, int afterKj) {
        if (ride == null) return null;
        RideProfile.DurabilityPoint fresh = ride.durabilityAt(0);
        RideProfile.DurabilityPoint later = ride.durabilityAt(afterKj);
        if (fresh == null || later == null || fresh.best5min() == null || later.best5min() == null
                || fresh.best5min() <= 0) {
            return null;
        }
        return Math.round(later.best5min() / fresh.best5min() * 1000) / 10.0;
    }
}
