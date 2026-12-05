package com.koval.trainingplannerbackend.training.running;

/**
 * A run resampled to one value per second of <em>moving</em> time. Watch auto-pauses and stops
 * (long gaps with almost no distance covered) are squeezed to one second, so a mean-max window
 * measures continuous running; GPS jumps are capped at {@link #MAX_SPEED} m/s.
 *
 * <p>{@code distance[k]} is the cumulative distance (m) after {@code k} moving seconds,
 * {@code heartRate[k]} the heart rate then (0 = none) and {@code altitude[k]} the altitude
 * ({@code NaN} = none).
 */
final class RunStream {

    /** Faster than any human run: segments above it are GPS glitches. */
    static final double MAX_SPEED = 12.0;
    private static final long PAUSE_GAP_SECONDS = 5;
    private static final double PAUSE_SPEED = 0.5;

    final double[] distance;
    final int[] heartRate;
    final double[] altitude;

    private RunStream(double[] distance, int[] heartRate, double[] altitude) {
        this.distance = distance;
        this.heartRate = heartRate;
        this.altitude = altitude;
    }

    int seconds() {
        return Math.max(0, distance.length - 1);
    }

    static RunStream of(RunSamples s) {
        int n = s.size();
        if (n < 2) return new RunStream(new double[0], new int[0], new double[0]);

        double[] movingT = new double[n];
        double[] cumDist = new double[n];
        double lastDist = s.distance()[0];
        int used = 1;
        int[] idx = new int[n]; // sample index behind each kept point
        idx[0] = 0;
        for (int i = 1; i < n; i++) {
            long dt = s.timestamps()[i] - s.timestamps()[idx[used - 1]];
            if (dt <= 0) continue;
            double d = s.distance()[i];
            double delta;
            if (!Double.isNaN(d) && !Double.isNaN(lastDist)) delta = Math.max(0, d - lastDist);
            else if (!Double.isNaN(s.speed()[i])) delta = s.speed()[i] * dt;
            else delta = 0;
            if (!Double.isNaN(d)) lastDist = d;
            delta = Math.min(delta, MAX_SPEED * dt);
            boolean paused = dt > PAUSE_GAP_SECONDS && delta / dt < PAUSE_SPEED;
            movingT[used] = movingT[used - 1] + (paused ? 1 : dt);
            cumDist[used] = cumDist[used - 1] + delta;
            idx[used] = i;
            used++;
        }
        int total = (int) Math.floor(movingT[used - 1]);
        if (total < 1) return new RunStream(new double[0], new int[0], new double[0]);

        double[] dist = new double[total + 1];
        int[] hr = new int[total + 1];
        double[] alt = new double[total + 1];
        int j = 1;
        for (int k = 0; k <= total; k++) {
            while (j < used - 1 && movingT[j] < k) j++;
            double t0 = movingT[j - 1];
            double t1 = movingT[j];
            double f = t1 > t0 ? Math.min(1, Math.max(0, (k - t0) / (t1 - t0))) : 1;
            dist[k] = cumDist[j - 1] + f * (cumDist[j] - cumDist[j - 1]);
            int a = idx[j - 1];
            int b = idx[j];
            int hrB = s.heartRate()[b];
            int hrA = s.heartRate()[a];
            hr[k] = f >= 0.5 ? (hrB > 0 ? hrB : hrA) : (hrA > 0 ? hrA : hrB);
            double altA = s.altitude()[a];
            double altB = s.altitude()[b];
            alt[k] = Double.isNaN(altA) ? altB
                    : Double.isNaN(altB) ? altA
                    : altA + f * (altB - altA);
        }
        return new RunStream(dist, hr, alt);
    }
}
