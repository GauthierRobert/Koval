package com.koval.trainingplannerbackend.training.metrics;

public final class TssCalculator {

    private TssCalculator() {}

    /**
     * Computes Training Stress Score from duration and intensity factor.
     * TSS = durationHours × IF² × 100
     *
     * @param durationSeconds workout duration in seconds
     * @param intensityFactor ratio of actual effort to threshold (e.g. 0.85 = 85% FTP)
     */
    public static double computeTss(double durationSeconds, double intensityFactor) {
        double durationHours = durationSeconds / 3600.0;
        return durationHours * intensityFactor * intensityFactor * 100.0;
    }

    /**
     * Swim TSS (sTSS) from duration and the intensity factor relative to CSS speed. Water
     * resistance grows with the cube of speed, so sTSS = durationHours × IF³ × 100.
     */
    public static double computeSwimTss(double durationSeconds, double intensityFactor) {
        double durationHours = durationSeconds / 3600.0;
        return durationHours * Math.pow(intensityFactor, 3) * 100.0;
    }

    /**
     * Heart-rate intensity factor for hrTSS: average heart rate over lactate threshold heart rate.
     * An hour at LTHR is 100 TSS, as for power.
     */
    public static double intensityFactorFromHeartRate(double avgHr, int lthr) {
        if (lthr <= 0 || avgHr <= 0) return 0.0;
        return avgHr / lthr;
    }

    /**
     * Heart-rate reserve fraction at threshold assumed when only max and resting heart rate are
     * known (lactate threshold sits around 85–90% of HRR in trained athletes).
     */
    static final double THRESHOLD_HEART_RATE_RESERVE = 0.85;

    /**
     * Banister TRIMP: minutes × HRr × 0.64 × e^(1.92 × HRr), with HRr the heart-rate reserve
     * fraction {@code (avgHr − rest) / (max − rest)}. Returns 0 when the inputs are unusable.
     */
    public static double trimp(double durationSeconds, double avgHr, int restingHr, int maxHr) {
        if (maxHr <= restingHr || restingHr <= 0 || avgHr <= restingHr) return 0.0;
        double hrr = Math.min(1.0, (avgHr - restingHr) / (maxHr - restingHr));
        return (durationSeconds / 60.0) * hrr * 0.64 * Math.exp(1.92 * hrr);
    }

    /**
     * TSS from Banister TRIMP, scaled so one hour at the assumed threshold heart-rate reserve
     * ({@value #THRESHOLD_HEART_RATE_RESERVE}) is 100, like an hour at FTP.
     */
    public static double tssFromTrimp(double durationSeconds, double avgHr, int restingHr, int maxHr) {
        double trimp = trimp(durationSeconds, avgHr, restingHr, maxHr);
        if (trimp <= 0) return 0.0;
        double hrr = THRESHOLD_HEART_RATE_RESERVE;
        double thresholdHourTrimp = 60.0 * hrr * 0.64 * Math.exp(1.92 * hrr);
        return trimp / thresholdHourTrimp * 100.0;
    }

    /**
     * Computes Intensity Factor from TSS and duration.
     * IF = sqrt(TSS / (durationHours × 100))
     *
     * @param tss the training stress score
     * @param durationSeconds workout duration in seconds
     */
    public static double computeIf(double tss, double durationSeconds) {
        double durationHours = durationSeconds / 3600.0;
        if (durationHours <= 0) return 0.0;
        return Math.sqrt(tss / (durationHours * 100.0));
    }

    /**
     * Maps a 1–10 RPE (Borg CR10) to an intensity factor using the Coggan/Allen
     * perceived-exertion table. The linear {@code rpe/10} mapping previously used
     * understates easy/recovery work — RPE 2 over an hour produced TSS=4, which is
     * nowhere near the metabolic cost of an hour of zone-1 spinning.
     *
     * <p>Reference curve (Training & Racing with a Power Meter, Allen/Coggan):
     * <pre>
     * RPE  1  2  3  4   5   6   7   8   9   10
     * IF  .50 .55 .60 .65 .75 .80 .85 .90 .95 1.05
     * </pre>
     */
    public static double intensityFactorFromRpe(int rpe) {
        int clamped = Math.max(1, Math.min(10, rpe));
        return switch (clamped) {
            case 1 -> 0.50;
            case 2 -> 0.55;
            case 3 -> 0.60;
            case 4 -> 0.65;
            case 5 -> 0.75;
            case 6 -> 0.80;
            case 7 -> 0.85;
            case 8 -> 0.90;
            case 9 -> 0.95;
            default -> 1.05; // RPE 10 — all-out, supra-threshold
        };
    }
}
