package com.koval.trainingplannerbackend.training.analytics;

import java.util.List;
import java.util.Map;

/**
 * Critical power and W′ fitted from the best 5, 10 and 20 minute efforts, as on the power page:
 * work is linear in time (W = CP·t + W′), so a least-squares line through (t, P·t) gives CP as
 * slope and W′ as intercept.
 */
final class CriticalPowerModel {

    static final List<Integer> DURATIONS = List.of(300, 600, 1200);

    /** CP in watts and W′ in joules. */
    record Fit(int cp, double wPrimeJoules) {}

    private CriticalPowerModel() {}

    /** Null with fewer than two usable efforts or a non-physical fit. */
    static Fit fit(Map<Integer, Double> bestPower) {
        double n = 0, st = 0, sw = 0;
        for (int t : DURATIONS) {
            Double p = bestPower.get(t);
            if (p == null || p <= 0) continue;
            n++;
            st += t;
            sw += p * t;
        }
        if (n < 2) return null;
        double mt = st / n;
        double mw = sw / n;
        double sxy = 0, sxx = 0;
        for (int t : DURATIONS) {
            Double p = bestPower.get(t);
            if (p == null || p <= 0) continue;
            sxy += (t - mt) * (p * t - mw);
            sxx += (t - mt) * (t - mt);
        }
        if (sxx == 0) return null;
        double cp = sxy / sxx;
        double wPrime = mw - cp * mt;
        if (cp <= 0 || wPrime <= 0) return null;
        return new Fit((int) Math.round(cp), wPrime);
    }
}
