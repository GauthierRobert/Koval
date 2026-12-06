package com.koval.trainingplannerbackend.training.cycling;

import com.koval.trainingplannerbackend.training.running.AerobicSignal;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * Turns one ride's samples into a {@link RideProfile}. Pure computation.
 *
 * <p>The decoupling follows the session analysis page: heart rate cleaned of spikes, the warm-up
 * (10 % of moving time, at most 10 min) and the cool-down (the easy tail) dropped, then the
 * Normalized Power per heartbeat of the two halves of the remaining seconds compared.
 */
public final class RideProfileCalculator {

    /** Work levels (kJ) at which durability is measured; 0 is the fresh reference. */
    public static final int[] DURABILITY_LEVELS_KJ = {0, 1000, 2000, 3000};

    private static final int MIN_SECONDS = 60;
    private static final int NP_WINDOW = 30;
    private static final int HR_MAX_WINDOW = 30;
    private static final int MIN_EF_SECONDS = 1200;
    private static final int MIN_DECOUPLING_SECONDS = 1200;
    private static final int WARMUP_CAP_SECONDS = 600;
    private static final double WARMUP_FRACTION = 0.1;
    private static final int FIVE_MIN = 300;
    private static final int TWENTY_MIN = 1200;

    private RideProfileCalculator() {}

    public static RideProfile compute(RideSamples samples) {
        RideStream s = RideStream.of(samples);
        int n = s.seconds();
        if (n < MIN_SECONDS) return RideProfile.noData();
        int[] hr = AerobicSignal.cleanHeartRate(s.heartRate);
        boolean hasHr = false;
        for (int v : hr) if (v > 0) { hasHr = true; break; }
        if (!s.hasPower && !hasHr) return RideProfile.noData();

        Double workKj = null, avgPower = null, np = null, vi = null, ef = null, decoupling = null;
        List<RideProfile.DurabilityPoint> durability = List.of();
        Map<Integer, Integer> powerHistogram = Map.of();
        if (s.hasPower) {
            long sum = 0;
            for (int p : s.power) sum += p;
            workKj = round(sum / 1000.0, 1);
            avgPower = round((double) sum / n, 1);
            double npValue = normalizedPower(s.power, 0, n);
            np = npValue > 0 ? round(npValue, 1) : null;
            vi = np != null && avgPower > 0 ? round(np / avgPower, 3) : null;
            powerHistogram = powerHistogram(s.power);
            durability = durability(s.power);
        }
        Double avgHr = hasHr ? round(meanPositive(hr), 1) : null;
        if (s.hasPower && hasHr) {
            ef = efficiencyFactor(s.power, hr);
            decoupling = decoupling(s.power, hr);
        }
        return new RideProfile(RideProfile.CURRENT_VERSION, n, workKj, avgPower, np, vi, avgHr,
                maxHeartRate(hr), ef, decoupling, powerHistogram,
                hasHr ? heartRateHistogram(hr) : Map.of(), durability);
    }

    /** NP ÷ average heart rate over the seconds that carry a heart-rate reading. */
    static Double efficiencyFactor(int[] power, int[] hr) {
        List<Integer> withHr = new ArrayList<>();
        for (int k = 0; k < hr.length; k++) if (hr[k] > 0) withHr.add(k);
        if (withHr.size() < MIN_EF_SECONDS) return null;
        return ratio(power, hr, withHr);
    }

    static Double decoupling(int[] power, int[] hr) {
        int n = power.length;
        int warmEnd = (int) Math.min(WARMUP_CAP_SECONDS, n * WARMUP_FRACTION);
        double[] output = new double[n];
        for (int k = 0; k < n; k++) output[k] = power[k];
        int coolStart = AerobicSignal.cooldownStart(output, warmEnd, n);
        List<Integer> steady = new ArrayList<>();
        for (int k = warmEnd; k < coolStart; k++) if (hr[k] > 0) steady.add(k);
        if (steady.size() < MIN_DECOUPLING_SECONDS) return null;
        int mid = steady.size() / 2;
        Double first = ratio(power, hr, steady.subList(0, mid));
        Double second = ratio(power, hr, steady.subList(mid, steady.size()));
        if (first == null || second == null || first <= 0) return null;
        return round((first - second) / first * 100, 1);
    }

    /** NP of the given seconds ÷ their mean heart rate; null when either is 0. */
    private static Double ratio(int[] power, int[] hr, List<Integer> seconds) {
        int[] watts = new int[seconds.size()];
        double hrSum = 0;
        for (int i = 0; i < watts.length; i++) {
            watts[i] = power[seconds.get(i)];
            hrSum += hr[seconds.get(i)];
        }
        double np = normalizedPower(watts, 0, watts.length);
        double meanHr = watts.length == 0 ? 0 : hrSum / watts.length;
        if (np <= 0 || meanHr <= 0) return null;
        return round(np / meanHr, 3);
    }

    /** Coggan NP of {@code power[from, to)}: 30 s rolling mean, fourth-power mean, fourth root. */
    static double normalizedPower(int[] power, int from, int to) {
        int len = to - from;
        if (len <= 0) return 0;
        if (len < NP_WINDOW) {
            double sum = 0;
            for (int i = from; i < to; i++) sum += power[i];
            return sum / len;
        }
        double window = 0;
        double sumPow = 0;
        int count = 0;
        for (int i = from; i < to; i++) {
            window += power[i];
            if (i - from >= NP_WINDOW) window -= power[i - NP_WINDOW];
            if (i - from >= NP_WINDOW - 1) {
                double v = window / NP_WINDOW;
                double v2 = v * v;
                sumPow += v2 * v2;
                count++;
            }
        }
        return count == 0 ? 0 : Math.pow(sumPow / count, 0.25);
    }

    /**
     * Best 5 and 20 minute power of the efforts that start once the cumulative work reached each
     * level of {@link #DURABILITY_LEVELS_KJ}. Levels the ride never reached are left out.
     */
    static List<RideProfile.DurabilityPoint> durability(int[] power) {
        int n = power.length;
        long[] prefix = new long[n + 1];
        for (int i = 0; i < n; i++) prefix[i + 1] = prefix[i] + power[i];
        List<RideProfile.DurabilityPoint> out = new ArrayList<>();
        for (int level : DURABILITY_LEVELS_KJ) {
            long joules = level * 1000L;
            int start = 0;
            while (start < n && prefix[start] < joules) start++;
            if (prefix[start] < joules || n - start < FIVE_MIN) break;
            Double best5 = bestMean(prefix, start, n, FIVE_MIN);
            Double best20 = bestMean(prefix, start, n, TWENTY_MIN);
            out.add(new RideProfile.DurabilityPoint(level, best5, best20));
        }
        return out;
    }

    /** Best mean over windows of {@code window} seconds starting at or after {@code start}. */
    private static Double bestMean(long[] prefix, int start, int n, int window) {
        if (n - start < window) return null;
        long best = 0;
        for (int i = start; i + window <= n; i++) {
            long sum = prefix[i + window] - prefix[i];
            if (sum > best) best = sum;
        }
        return best > 0 ? round((double) best / window, 1) : null;
    }

    static Map<Integer, Integer> powerHistogram(int[] power) {
        Map<Integer, Integer> out = new TreeMap<>();
        for (int p : power) {
            int band = p / RideProfile.POWER_BAND_WATTS * RideProfile.POWER_BAND_WATTS;
            out.merge(band, 1, Integer::sum);
        }
        return out;
    }

    static Map<Integer, Integer> heartRateHistogram(int[] hr) {
        Map<Integer, Integer> out = new TreeMap<>();
        for (int v : hr) if (v > 0) out.merge(v, 1, Integer::sum);
        return out;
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

    private static double meanPositive(int[] values) {
        long sum = 0;
        int count = 0;
        for (int v : values) {
            if (v > 0) {
                sum += v;
                count++;
            }
        }
        return count == 0 ? 0 : (double) sum / count;
    }

    private static double round(double v, int decimals) {
        double f = Math.pow(10, decimals);
        return Math.round(v * f) / f;
    }
}
