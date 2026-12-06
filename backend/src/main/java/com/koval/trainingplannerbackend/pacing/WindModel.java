package com.koval.trainingplannerbackend.pacing;

/**
 * Wind maths for bike pacing. Directions follow the meteorological convention: the wind direction is where
 * the wind blows FROM, in degrees clockwise from north (a 270° wind is a westerly, blowing towards the east).
 */
final class WindModel {

    /** Below this resultant length (share of the mean speed) the hourly directions cancel out: no direction. */
    private static final double MIN_RESULTANT_RATIO = 0.05;

    private WindModel() {}

    /**
     * Head/tail component (same unit as {@code windSpeed}) felt by a rider travelling on {@code bearingDeg}:
     * {@code w · cos(windFrom − bearing)}. Positive = headwind (riding into the wind), negative = tailwind,
     * zero for a pure crosswind. The crosswind part is ignored by the model (no yaw penalty).
     */
    static double headwindComponent(double windSpeed, double windFromDeg, double bearingDeg) {
        return windSpeed * Math.cos(Math.toRadians(windFromDeg - bearingDeg));
    }

    /**
     * Circular (vector) mean of directions in degrees, each weighted by {@code weights[i]} (e.g. the wind
     * speed of that hour, so calm hours barely count). Returns a value in [0, 360), or {@code null} when there
     * is no positive weight or the directions cancel out (e.g. north and south winds of equal strength).
     */
    static Double circularMeanDeg(double[] directionsDeg, double[] weights) {
        double x = 0;
        double y = 0;
        double totalWeight = 0;
        for (int i = 0; i < directionsDeg.length; i++) {
            double w = weights[i];
            if (!(w > 0) || Double.isNaN(directionsDeg[i])) continue;
            double rad = Math.toRadians(directionsDeg[i]);
            x += w * Math.cos(rad);
            y += w * Math.sin(rad);
            totalWeight += w;
        }
        if (totalWeight <= 0) return null;
        if (Math.hypot(x, y) < MIN_RESULTANT_RATIO * totalWeight) return null;
        return (Math.toDegrees(Math.atan2(y, x)) + 360.0) % 360.0;
    }
}
