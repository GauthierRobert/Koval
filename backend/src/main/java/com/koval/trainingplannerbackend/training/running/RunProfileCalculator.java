package com.koval.trainingplannerbackend.training.running;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * Turns one run's samples into a {@link RunProfile}: the mean-max pace curve and the aerobic
 * figures (efficiency, decoupling) that the trend compares between runs. Pure computation.
 *
 * <p>The steady part follows the session analysis page: moving seconds (stops left out) with
 * cleaned heart rate, without the warm-up (10 % of moving time, at most 10 min) and the
 * cool-down (the easy tail, at most 10 min); see {@link AerobicSignal}. The decoupling compares
 * the efficiency (grade-adjusted speed per heartbeat) of its two halves. Efficiency and average
 * speed use the raw speed: the trend compares them between runs and leaves hilly runs out.
 */
public final class RunProfileCalculator {

    /** Durations (seconds) reported in the pace curve: 30 s to 3 h. */
    public static final int[] CURVE_DURATIONS = {
            30, 60, 120, 180, 300, 600, 720, 1200, 1800, 2700, 3600, 5400, 7200, 10800
    };

    private static final int WARMUP_CAP_SECONDS = 600;
    private static final double WARMUP_FRACTION = 0.1;
    private static final int MIN_EFFICIENCY_SECONDS = 300;
    private static final int MIN_DECOUPLING_SECONDS = 1200;
    private static final int HR_MAX_WINDOW = 30;
    private static final int CHUNK_SECONDS = 60;
    private static final double CLIMB_HYSTERESIS_M = 3.0;
    /** Below this speed (m/s) the runner is standing (traffic light, café), not running. */
    private static final double STOP_SPEED = 0.5;

    private RunProfileCalculator() {}

    public static RunProfile compute(RunSamples samples) {
        RunStream stream = RunStream.of(samples);
        if (stream.seconds() < CURVE_DURATIONS[0]) return RunProfile.noData();
        Map<Integer, Double> curve = paceCurve(stream.distance);
        if (curve.isEmpty()) return RunProfile.noData();

        Steady steady = steady(stream);
        Double efficiency = null;
        Double decoupling = null;
        if (steady.seconds.size() >= MIN_EFFICIENCY_SECONDS && steady.avgHr > 0 && steady.avgSpeed > 0) {
            efficiency = round(steady.avgSpeed * 60 / steady.avgHr, 3);
            if (steady.seconds.size() >= MIN_DECOUPLING_SECONDS) decoupling = decoupling(steady);
        }
        return new RunProfile(RunProfile.CURRENT_VERSION, curve,
                steady.seconds.size(),
                steady.avgSpeed > 0 ? round(steady.avgSpeed, 3) : null,
                steady.avgHr > 0 ? round(steady.avgHr, 1) : null,
                efficiency, decoupling,
                maxHeartRate(stream.heartRate),
                paceVariability(stream, steady.seconds),
                climbPerKm(stream),
                heartRateHistogram(steady.hr));
    }

    /** Best average speed (m/s) per curve duration, from the cumulative distance per second. */
    static Map<Integer, Double> paceCurve(double[] cumDist) {
        int n = cumDist.length - 1;
        Map<Integer, Double> curve = new LinkedHashMap<>();
        for (int dur : CURVE_DURATIONS) {
            if (dur > n) break;
            double best = 0;
            for (int i = 0; i + dur <= n; i++) {
                double d = cumDist[i + dur] - cumDist[i];
                if (d > best) best = d;
            }
            if (best > 0) curve.put(dur, round(best / dur, 3));
        }
        return curve;
    }

    /**
     * The steady part: stream seconds kept, cleaned heart rate and grade-adjusted distance per
     * stream second, and the raw averages over the kept seconds.
     */
    private record Steady(List<Integer> seconds, int[] hr, double[] gradedStep, double avgSpeed, double avgHr) {}

    /** Moving seconds after the warm-up and before the cool-down that carry heart rate. */
    private static Steady steady(RunStream s) {
        int total = s.seconds();
        int[] hr = AerobicSignal.cleanHeartRate(s.heartRate);
        double[] factors = AerobicSignal.gradeFactors(s.distance, s.altitude);
        double[] graded = new double[total + 1];
        List<Integer> moving = new ArrayList<>();
        for (int k = 1; k <= total; k++) {
            double step = s.distance[k] - s.distance[k - 1];
            graded[k] = step * (factors == null ? 1 : factors[k]);
            if (step >= STOP_SPEED) moving.add(k);
        }
        double[] output = moving.stream().mapToDouble(k -> graded[k]).toArray();
        int warmup = (int) Math.min(WARMUP_CAP_SECONDS, moving.size() * WARMUP_FRACTION);
        int cooldown = AerobicSignal.cooldownStart(output, warmup, moving.size());

        List<Integer> seconds = new ArrayList<>();
        double dist = 0;
        double hrSum = 0;
        for (int k : moving.subList(warmup, cooldown)) {
            if (hr[k] <= 0) continue;
            seconds.add(k);
            dist += s.distance[k] - s.distance[k - 1];
            hrSum += hr[k];
        }
        int count = seconds.size();
        return count == 0
                ? new Steady(seconds, hr, graded, 0, 0)
                : new Steady(seconds, hr, graded, dist / count, hrSum / count);
    }

    private static Double decoupling(Steady steady) {
        List<Integer> seconds = steady.seconds;
        int mid = seconds.size() / 2;
        double first = efficiency(steady, seconds.subList(0, mid));
        double second = efficiency(steady, seconds.subList(mid, seconds.size()));
        if (first <= 0 || second <= 0) return null;
        return round((first - second) / first * 100, 1);
    }

    /** Grade-adjusted distance per heartbeat. */
    private static double efficiency(Steady steady, List<Integer> seconds) {
        double dist = 0;
        double hr = 0;
        for (int k : seconds) {
            dist += steady.gradedStep[k];
            hr += steady.hr[k];
        }
        return hr > 0 ? dist / hr : 0;
    }

    /** Highest 30-second mean heart rate over windows fully covered by the sensor. */
    static Integer maxHeartRate(int[] hr) {
        if (hr.length < HR_MAX_WINDOW) return null;
        long sum = 0;
        int missing = 0;
        double best = 0;
        for (int i = 0; i < hr.length; i++) {
            sum += hr[i];
            if (hr[i] <= 0) missing++;
            if (i >= HR_MAX_WINDOW) {
                sum -= hr[i - HR_MAX_WINDOW];
                if (hr[i - HR_MAX_WINDOW] <= 0) missing--;
            }
            if (i >= HR_MAX_WINDOW - 1 && missing == 0) best = Math.max(best, (double) sum / HR_MAX_WINDOW);
        }
        return best > 0 ? (int) Math.round(best) : null;
    }

    /** Seconds per beat per minute over the moving stream (0 = no reading, left out). */
    static Map<Integer, Integer> heartRateHistogram(int[] cleanedHr) {
        Map<Integer, Integer> out = new TreeMap<>();
        for (int k = 1; k < cleanedHr.length; k++) if (cleanedHr[k] > 0) out.merge(cleanedHr[k], 1, Integer::sum);
        return out;
    }

    /** Coefficient of variation of the 1-minute speeds of the steady part; null below 3 minutes. */
    private static Double paceVariability(RunStream s, List<Integer> seconds) {
        if (seconds.size() < 3 * CHUNK_SECONDS) return null;
        int start = seconds.getFirst();
        int end = seconds.getLast();
        List<Double> speeds = new ArrayList<>();
        for (int k = start; k + CHUNK_SECONDS <= end; k += CHUNK_SECONDS) {
            speeds.add((s.distance[k + CHUNK_SECONDS] - s.distance[k]) / CHUNK_SECONDS);
        }
        if (speeds.size() < 3) return null;
        double mean = speeds.stream().mapToDouble(Double::doubleValue).average().orElse(0);
        if (mean <= 0) return null;
        double var = speeds.stream().mapToDouble(v -> (v - mean) * (v - mean)).sum() / speeds.size();
        return round(Math.sqrt(var) / mean, 3);
    }

    /** Ascent per kilometer with a 3 m hysteresis so altimeter noise does not add up. */
    static Double climbPerKm(RunStream s) {
        double km = s.distance[s.seconds()] / 1000;
        if (km < 1) return null;
        double ref = Double.NaN;
        double gain = 0;
        for (double alt : s.altitude) {
            if (Double.isNaN(alt)) continue;
            if (Double.isNaN(ref)) {
                ref = alt;
            } else if (alt - ref >= CLIMB_HYSTERESIS_M) {
                gain += alt - ref;
                ref = alt;
            } else if (ref - alt >= CLIMB_HYSTERESIS_M) {
                ref = alt;
            }
        }
        return Double.isNaN(ref) ? null : round(gain / km, 1);
    }

    private static double round(double v, int decimals) {
        double f = Math.pow(10, decimals);
        return Math.round(v * f) / f;
    }
}
