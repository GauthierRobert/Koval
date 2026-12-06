package com.koval.trainingplannerbackend.training.analytics;

import com.koval.trainingplannerbackend.training.analytics.dto.IntensityZones;

import java.time.LocalDate;
import java.util.Map;

/**
 * Pure maths of the intensity distribution: splitting a histogram into three zones and naming
 * the model of a distribution.
 */
final class IntensityDistributionCalculator {

    /** Z1/Z2 boundary on power: the top of the endurance zone, about the first threshold. */
    static final double POWER_LOWER = 0.75;
    /** Z1/Z2 boundary on heart rate: top of Friel's zone 2. */
    static final double HEART_RATE_LOWER = 0.89;
    /** Z2/Z3 boundary: the threshold itself (FTP or LTHR). */
    static final double UPPER = 1.0;
    /** Below this much time a week is too thin to name its model. */
    static final long MIN_SECONDS_FOR_MODEL = 3600;
    static final double POLARIZED_INDEX = 2.0;

    private IntensityDistributionCalculator() {}

    /** Seconds in Z1, Z2, Z3. */
    record Split(long z1, long z2, long z3) {
        Split plus(Split o) {
            return new Split(z1 + o.z1, z2 + o.z2, z3 + o.z3);
        }

        long total() {
            return z1 + z2 + z3;
        }
    }

    static final Split EMPTY = new Split(0, 0, 0);

    /**
     * Splits a histogram (lower bound of a band → seconds) around a threshold. A band counts in
     * the zone of its midpoint.
     *
     * @param bandWidth width of a band in the histogram's unit (10 W for power, 1 bpm for heart rate)
     */
    static Split split(Map<Integer, Integer> histogram, double bandWidth, double threshold, double lowerFraction) {
        if (histogram == null || threshold <= 0) return EMPTY;
        double lower = threshold * lowerFraction;
        double upper = threshold * UPPER;
        long z1 = 0, z2 = 0, z3 = 0;
        for (Map.Entry<Integer, Integer> e : histogram.entrySet()) {
            if (e.getKey() == null || e.getValue() == null) continue;
            double mid = e.getKey() + (bandWidth > 1 ? bandWidth / 2 : 0);
            if (mid < lower) z1 += e.getValue();
            else if (mid <= upper) z2 += e.getValue();
            else z3 += e.getValue();
        }
        return new Split(z1, z2, z3);
    }

    /** Polarization index of Treff et al. on time shares; Z2 counts as 1 % when empty. */
    static Double polarizationIndex(Split s) {
        long total = s.total();
        if (total == 0) return null;
        double f1 = (double) s.z1 / total;
        double f2 = Math.max(0.01, (double) s.z2 / total);
        double f3 = (double) s.z3 / total;
        if (f3 == 0) return 0.0;
        return Math.round(Math.log10(f1 / f2 * f3 * 100) * 100) / 100.0;
    }

    static IntensityModel model(Split s) {
        if (s.total() < MIN_SECONDS_FOR_MODEL) return null;
        if (s.z2 >= s.z1 && s.z2 >= s.z3) return IntensityModel.THRESHOLD;
        if (s.z3 >= s.z1 && s.z3 > s.z2) return IntensityModel.HIGH_INTENSITY;
        if (s.z2 > s.z3) return IntensityModel.PYRAMIDAL;
        Double pi = polarizationIndex(s);
        return pi != null && pi > POLARIZED_INDEX ? IntensityModel.POLARIZED : null;
    }

    static IntensityZones zones(LocalDate weekStart, Split s, int sessions) {
        return new IntensityZones(weekStart, s.z1, s.z2, s.z3, sessions, model(s), polarizationIndex(s));
    }
}
