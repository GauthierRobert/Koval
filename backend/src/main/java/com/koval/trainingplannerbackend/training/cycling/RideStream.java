package com.koval.trainingplannerbackend.training.cycling;

/**
 * A ride resampled to one value per second of <em>moving</em> time. Each record covers the
 * seconds since the previous one (smart recording leaves gaps of a few seconds); a longer gap is
 * a stop or an auto-pause and counts as one second, so stops never stretch a mean-max window.
 * Coasting at 0 W stays in, as for Normalized Power.
 *
 * <p>{@code power[k]} is the power in watts during moving second {@code k} (0 when the record has
 * none), {@code heartRate[k]} the heart rate (0 = none).
 */
final class RideStream {

    /** A gap longer than this between two records is a stop. */
    static final long PAUSE_GAP_SECONDS = 10;

    final int[] power;
    final int[] heartRate;
    /** Whether at least one record carries a power value. */
    final boolean hasPower;

    private RideStream(int[] power, int[] heartRate, boolean hasPower) {
        this.power = power;
        this.heartRate = heartRate;
        this.hasPower = hasPower;
    }

    int seconds() {
        return power.length;
    }

    static RideStream of(RideSamples s) {
        int n = s.size();
        if (n == 0) return new RideStream(new int[0], new int[0], false);
        long total = 1;
        for (int i = 1; i < n; i++) total += span(s.timestamps()[i] - s.timestamps()[i - 1]);
        int[] power = new int[(int) total];
        int[] hr = new int[(int) total];
        boolean hasPower = false;
        int k = 0;
        for (int i = 0; i < n; i++) {
            long covered = i == 0 ? 1 : span(s.timestamps()[i] - s.timestamps()[i - 1]);
            int p = s.power()[i];
            if (p >= 0) hasPower = true;
            for (long j = 0; j < covered; j++) {
                power[k] = Math.max(0, p);
                hr[k] = s.heartRate()[i];
                k++;
            }
        }
        return new RideStream(power, hr, hasPower);
    }

    /** Seconds a record covers: the gap since the previous record, or one second after a stop. */
    private static long span(long dt) {
        if (dt <= 0) return 0;
        return dt > PAUSE_GAP_SECONDS ? 1 : dt;
    }
}
