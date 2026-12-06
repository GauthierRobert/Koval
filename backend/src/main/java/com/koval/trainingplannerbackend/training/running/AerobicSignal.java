package com.koval.trainingplannerbackend.training.running;

import java.util.Arrays;

/**
 * Building blocks of the aerobic decoupling: heart-rate cleaning, slope adjustment of speed and
 * detection of the cool-down. They mirror the session analysis page
 * ({@code frontend/.../session-analysis/analysis/decoupling-stream.ts}) so a run shows the same
 * decoupling there and in the running analytics; change both together. Pure computation.
 */
public final class AerobicSignal {

    /** Heart rates outside this range are sensor glitches. */
    static final int HR_MIN = 40;
    static final int HR_MAX = 220;
    /** Spike filter: median over this many seconds either side. */
    private static final int HR_MEDIAN_HALF = 2;
    /** Altitude smoothing and grade window, seconds either side. */
    private static final int ALT_SMOOTH_HALF = 15;
    private static final int GRADE_HALF = 15;
    /** Shortest stretch (m) a grade is measured over: below it altitude noise dominates. */
    private static final double MIN_GRADE_DIST_M = 20;
    private static final double MAX_GRADE = 0.2;
    private static final double MAX_DOWNHILL = 0.1;
    /** Grades this small are treated as flat, so altimeter noise never moves a flat run. */
    private static final double FLAT_GRADE = 0.01;
    /** Extra cost per unit of uphill grade (ACSM: 0.9 vertical / 0.2 horizontal). */
    private static final double UPHILL_COST = 4.5;
    /** Share of seconds that must carry altitude for the slope to be trusted. */
    private static final double MIN_ALTITUDE_SHARE = 0.8;
    /** Cool-down: the tail whose centred-minute output stays under 80 % of the typical output. */
    private static final int COOLDOWN_WINDOW_SECONDS = 60;
    private static final double COOLDOWN_LEVEL = 0.8;
    private static final int COOLDOWN_CAP_SECONDS = 600;
    private static final double COOLDOWN_CAP_FRACTION = 0.15;

    private AerobicSignal() {}

    /**
     * Drops impossible values and smooths single-sample spikes (optical sensors, straps losing
     * contact) with a short running median. 0 = no reading.
     */
    public static int[] cleanHeartRate(int[] hr) {
        int n = hr.length;
        int[] valid = new int[n];
        for (int i = 0; i < n; i++) valid[i] = hr[i] >= HR_MIN && hr[i] <= HR_MAX ? hr[i] : 0;
        int[] out = new int[n];
        int[] win = new int[2 * HR_MEDIAN_HALF + 1];
        for (int i = 0; i < n; i++) {
            if (valid[i] == 0) continue;
            int count = 0;
            for (int j = Math.max(0, i - HR_MEDIAN_HALF); j <= Math.min(n - 1, i + HR_MEDIAN_HALF); j++) {
                if (valid[j] > 0) win[count++] = valid[j];
            }
            Arrays.sort(win, 0, count);
            out[i] = win[count / 2];
        }
        return out;
    }

    /**
     * How much faster the same effort would be on the flat (uphill > 1, downhill < 1). Uphill
     * follows the ACSM running equation (+4.5 % per % of grade); downhill saves half that rate and
     * stops saving below −10 %.
     */
    static double gradeFactor(double grade) {
        double g = Math.max(-MAX_DOWNHILL, Math.min(MAX_GRADE, grade));
        if (Math.abs(g) < FLAT_GRADE) return 1;
        return g > 0 ? 1 + UPHILL_COST * g : 1 + UPHILL_COST / 2 * g;
    }

    /**
     * Slope factor per second from altitude smoothed over about 30 s; null when the run has too
     * little altitude to say anything.
     *
     * @param distance cumulative distance per second (m)
     * @param altitude altitude per second (m), {@code NaN} = none
     */
    static double[] gradeFactors(double[] distance, double[] altitude) {
        int n = altitude.length;
        long known = Arrays.stream(altitude).filter(Double::isFinite).count();
        if (n < 2 * GRADE_HALF || known < n * MIN_ALTITUDE_SHARE) return null;
        double[] smooth = movingMean(altitude, ALT_SMOOTH_HALF);
        double[] factors = new double[n];
        for (int i = 0; i < n; i++) {
            int a = Math.max(0, i - GRADE_HALF);
            int b = Math.min(n - 1, i + GRADE_HALF);
            double run = distance[b] - distance[a];
            boolean usable = run >= MIN_GRADE_DIST_M && Double.isFinite(smooth[a]) && Double.isFinite(smooth[b]);
            factors[i] = usable ? gradeFactor((smooth[b] - smooth[a]) / run) : 1;
        }
        return factors;
    }

    /**
     * Index where the cool-down starts within [from, to): the tail whose output, averaged over a
     * centred minute, stays below 80 % of the median of that range, at most 10 min or 15 % of it.
     * Returns {@code to} when the session ends at pace.
     */
    public static int cooldownStart(double[] output, int from, int to) {
        int len = to - from;
        if (len < 2 * COOLDOWN_WINDOW_SECONDS) return to;
        double[] rolling = movingMean(Arrays.copyOfRange(output, from, to), COOLDOWN_WINDOW_SECONDS / 2);
        double[] sorted = rolling.clone();
        Arrays.sort(sorted);
        double typical = sorted[sorted.length / 2];
        if (typical <= 0) return to;
        int cap = Math.min(COOLDOWN_CAP_SECONDS, (int) Math.floor(len * COOLDOWN_CAP_FRACTION));
        int start = to;
        while (start > to - cap && rolling[start - 1 - from] < typical * COOLDOWN_LEVEL) start--;
        return start;
    }

    /** Centred moving mean over ±half samples, ignoring {@code NaN}. */
    private static double[] movingMean(double[] v, int half) {
        int n = v.length;
        double[] out = new double[n];
        double sum = 0;
        int count = 0;
        for (int i = 0; i < Math.min(half, n); i++) {
            if (Double.isFinite(v[i])) {
                sum += v[i];
                count++;
            }
        }
        for (int i = 0; i < n; i++) {
            int add = i + half;
            if (add < n && Double.isFinite(v[add])) {
                sum += v[add];
                count++;
            }
            int drop = i - half - 1;
            if (drop >= 0 && Double.isFinite(v[drop])) {
                sum -= v[drop];
                count--;
            }
            out[i] = count > 0 ? sum / count : Double.NaN;
        }
        return out;
    }
}
