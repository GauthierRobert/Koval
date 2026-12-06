package com.koval.trainingplannerbackend.pacing;

import com.koval.trainingplannerbackend.pacing.dto.AthleteProfile;
import com.koval.trainingplannerbackend.pacing.dto.PacingSegment;
import com.koval.trainingplannerbackend.pacing.dto.PacingSummary;
import com.koval.trainingplannerbackend.pacing.gpx.CourseSegment;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;

@Service
class BikePacingService {

    private final BikeSpeedService speedService;

    BikePacingService(BikeSpeedService speedService) {
        this.speedService = speedService;
    }

    // Physics constants
    private static final double BIKE_WEIGHT_KG = 8.0;
    private static final double MAX_SPEED_MS = 22.0;
    private static final double MIN_SPEED_MS = 2.0;

    /** Gradient response: maps road gradient (decimal) to power multiplier.
     *  Downhill → less power needed; steep climb → more power needed. */
    private static final double[] GRAD_KNOTS   = {-0.08, -0.03, 0.0, 0.05, 0.12};
    private static final double[] GRAD_FACTORS = { 0.60,  0.85, 1.0, 1.15, 1.30};

    /** Power bounds: 60%–130% of GTP prevents unrealistic extremes. */
    private static final double MAX_POWER_RATIO = 1.30;
    private static final double MIN_POWER_RATIO = 0.60;

    /** Budget balancing: scale powers until the plan's normalized power = GTP. */
    private static final int BUDGET_MAX_ITERATIONS = 8;
    private static final double BUDGET_CONVERGENCE = 0.001;

    /** Transition smoothing: caps segment-to-segment power delta at 10%. */
    private static final double MAX_POWER_DELTA_RATIO = 0.10;

    // Aero correction
    private static final double AERO_BONUS_SCALE = 0.08;
    private static final double V_LOW = 4.0;
    private static final double V_HIGH = 12.0;
    private static final double CDA_REFERENCE = 0.32;

    /** Fatigue: TSS-based model; denominator 500 normalizes fatigue to 0–1 range. */
    private static final double FATIGUE_DENOMINATOR = 500.0;
    private static final int NUTRITION_INTERVAL_MIN = 20;
    private static final double CARBS_PER_HOUR = 80.0;
    private static final double KCAL_FACTOR = 3.6;

    /** Smart target: standard cycling power-duration curve — distance (m) → % FTP. */
    private static final double[] DIST_POINTS   = {20_000, 40_000, 90_000, 180_000};
    private static final double[] FTP_PCTS      = {0.95,  0.90,  0.82,   0.72};
    private static final double[] TRI_FTP_PCTS  = {0.88,  0.83,  0.77,   0.68};

    /** Fatigue resistance on bike: ±6% × (fr − 0.5), i.e. at most ±3% of the target, phased in by distance. */
    private static final double DURABILITY_SCALE = 0.06;
    private static final double DURABILITY_FROM_M = 40_000;
    private static final double DURABILITY_FULL_M = 180_000;

    /** Wind: reference rider speed for the equivalent-headwind conversion, and a sanity cap. */
    private static final double WIND_REFERENCE_SPEED_MS = 10.0;
    private static final double MAX_WIND_KMH = 80.0;

    record BikeAero(double cda, double crr) {}

    /** {@code windSpeed}: headwind along the direction of travel (m/s), negative for a tailwind. */
    record BikeEnvironment(int riderWeightKg, double windSpeed, BikeAero aero) {
        double totalMass() { return riderWeightKg + BIKE_WEIGHT_KG; }

        BikeEnvironment withWind(double headwindMs) {
            return headwindMs == windSpeed ? this : new BikeEnvironment(riderWeightKg, headwindMs, aero);
        }
    }

    record BikeTarget(int power, String basis, Integer computed) {}

    // ---- TARGET COMPUTATION ----

    BikeTarget computeEffectiveTarget(List<CourseSegment> segments, AthleteProfile profile, boolean isTriathlon) {
        double totalDistance = segments.stream().mapToDouble(CourseSegment::length).sum();
        double totalElevGain = segments.stream()
                .mapToDouble(s -> Math.max(0, (s.endElevation() - s.startElevation())))
                .sum();

        if (profile.targetPowerWatts() != null && profile.targetPowerWatts() > 0) {
            return new BikeTarget(profile.targetPowerWatts(), null, null);
        }

        int base = computeTarget(totalDistance, totalElevGain, profile.ftp(), isTriathlon);
        double durability = durabilityFactor(totalDistance, profile.fatigueResistance());
        int power = (int) Math.round(base * durability);
        int pct = (int) Math.round(100.0 * power / profile.ftp());
        String basis = pct + "% FTP for " + PacingUtils.formatDistKm(totalDistance) + " course"
                + (totalElevGain > 50 ? " (" + (int) totalElevGain + "m climbing)" : "")
                + (Math.abs(durability - 1.0) >= 0.005
                        ? (durability > 1 ? ", raised" : ", lowered") + " for fatigue resistance"
                        : "");
        return new BikeTarget(power, basis, power);
    }

    /**
     * Bike effect of fatigue resistance: the distance → %FTP table describes an average rider; a durable
     * rider (factor above 0.5) holds a higher share of FTP on long courses, a less durable one a lower share.
     * The adjustment is {@code ±DURABILITY_SCALE × (fr − 0.5)}, phased in linearly from
     * {@value #DURABILITY_FROM_M} m (no effect on short TTs) to {@value #DURABILITY_FULL_M} m (full effect),
     * so at most ±3% on an Ironman bike. Only the computed target moves: a manual target power is kept.
     */
    static double durabilityFactor(double totalDistM, Double fatigueResistance) {
        if (fatigueResistance == null) return 1.0;
        double fr = Math.max(0.0, Math.min(1.0, fatigueResistance));
        double weight = Math.max(0.0, Math.min(1.0,
                (totalDistM - DURABILITY_FROM_M) / (DURABILITY_FULL_M - DURABILITY_FROM_M)));
        return 1.0 + DURABILITY_SCALE * (fr - AthleteProfile.NEUTRAL_FATIGUE_RESISTANCE) * weight;
    }

    /**
     * Equivalent constant headwind (m/s) of a wind of {@code windKmh} blowing from a random direction
     * relative to the rider. Averaged over headings, aero drag goes as {@code v² + w²/2}, so the steady
     * headwind with the same cost at the reference speed is {@code √(v² + w²/2) − v}. Head and tail
     * sections do not cancel out: wind always costs time.
     */
    static double equivalentHeadwindMs(Double windKmh) {
        if (windKmh == null || windKmh <= 0) return 0.0;
        double w = Math.min(windKmh, MAX_WIND_KMH) / 3.6;
        return Math.sqrt(WIND_REFERENCE_SPEED_MS * WIND_REFERENCE_SPEED_MS + w * w / 2.0) - WIND_REFERENCE_SPEED_MS;
    }

    /**
     * Headwind (m/s, negative = tailwind) applied to each section.
     * <ul>
     *   <li>No wind: 0 everywhere.</li>
     *   <li>Speed only: the {@link #equivalentHeadwindMs equivalent headwind} everywhere (unchanged model).</li>
     *   <li>Speed and direction ({@code windFromDeg}, where the wind blows from): the signed head/tail
     *       component {@code w · cos(windFrom − bearing)} along each section's GPX travel bearing. The
     *       crosswind part is ignored (no yaw penalty). A section without coordinates falls back to the
     *       equivalent headwind.</li>
     * </ul>
     */
    static double[] sectionHeadwindsMs(List<CourseSegment> course, Double windKmh, Double windFromDeg) {
        double[] headwinds = new double[course.size()];
        if (windKmh == null || windKmh <= 0) return headwinds;
        double equivalent = equivalentHeadwindMs(windKmh);
        double w = Math.min(windKmh, MAX_WIND_KMH) / 3.6;
        for (int i = 0; i < headwinds.length; i++) {
            Double bearing = windFromDeg == null ? null : course.get(i).bearingDeg();
            headwinds[i] = bearing == null ? equivalent : WindModel.headwindComponent(w, windFromDeg, bearing);
        }
        return headwinds;
    }

    private int computeTarget(double totalDistM, double elevGainM, int ftp, boolean isTriathlon) {
        double[] pcts = isTriathlon ? TRI_FTP_PCTS : FTP_PCTS;
        double basePct = PacingUtils.interpolate(totalDistM, DIST_POINTS, pcts);

        double distKm = totalDistM / 1000.0;
        double gainPerKm = distKm > 0 ? elevGainM / distKm : 0;
        double elevPenalty = 0;
        if (gainPerKm > 5.0) {
            elevPenalty = ((gainPerKm - 5.0) / 10.0) * 0.015;
            elevPenalty = Math.min(elevPenalty, 0.05);
        }

        return (int) Math.round(ftp * (basePct - elevPenalty));
    }

    // ---- SEGMENT GENERATION ----

    /**
     * Generate bike pacing segments in a 4-phase pipeline:
     * 1. Allocate raw powers per segment based on gradient + aero
     * 2. Balance the effort so the plan's normalized power (NP) = GTP
     * 3. Smooth transitions (cap segment-to-segment delta at 10%)
     * 4. Re-balance after smoothing, then build output segments with fatigue/nutrition
     *
     * <p>The target is held as NP, not average power: riding harder on climbs and easier on descents at the
     * same average power costs more than riding steadily, so an average-power budget planned a harder race
     * than the target (on a hilly 70.3 course, about 2.5% above it).</p>
     */
    List<PacingSegment> generateSegments(List<CourseSegment> course, AthleteProfile profile) {
        int ftp = profile.ftp();
        BikeEnvironment env = new BikeEnvironment(profile.weightKg(), 0.0, getBikeAero(profile.bikeType()));
        double[] headwinds = sectionHeadwindsMs(course, profile.windSpeedKmh(), profile.windDirectionDeg());
        boolean windy = profile.windSpeedKmh() != null && profile.windSpeedKmh() > 0;
        double gtp = profile.targetPowerWatts();

        double[] powers = allocateRawPowers(course, gtp, env, headwinds);
        powers = balanceNormalizedPower(powers, course, gtp, env, headwinds);
        smoothTransitions(powers, gtp);
        powers = balanceNormalizedPower(powers, course, gtp, env, headwinds);
        return buildOutputSegments(powers, course, ftp, profile, env, headwinds, windy);
    }

    private double[] allocateRawPowers(List<CourseSegment> course, double gtp, BikeEnvironment baseEnv,
                                       double[] headwinds) {
        int n = course.size();
        double[] powers = new double[n];

        for (int i = 0; i < n; i++) {
            CourseSegment seg = course.get(i);
            BikeEnvironment env = baseEnv.withWind(headwinds[i]);
            double gradDecimal = seg.averageGradient() / 100.0;

            double gradFactor = PacingUtils.interpolate(gradDecimal, GRAD_KNOTS, GRAD_FACTORS);

            double v = speedService.steadyStateSpeed(gtp, gradDecimal, seg.startElevation(), env);
            double aeroBonus = (CDA_REFERENCE - env.aero().cda()) / CDA_REFERENCE;
            double speedFrac = Math.max(0, Math.min((v - V_LOW) / (V_HIGH - V_LOW), 1));
            double aeroCorrectionFactor = 1.0 - aeroBonus * speedFrac * AERO_BONUS_SCALE;

            powers[i] = gtp * gradFactor * aeroCorrectionFactor;
            powers[i] = clampPower(powers[i], gtp);
        }

        return powers;
    }

    private double[] balanceNormalizedPower(double[] powers, List<CourseSegment> course, double gtp,
                                            BikeEnvironment env, double[] headwinds) {
        int n = powers.length;
        double[] balanced = powers.clone();
        double[] times = new double[n];

        for (int iter = 0; iter < BUDGET_MAX_ITERATIONS; iter++) {
            for (int i = 0; i < n; i++) {
                CourseSegment seg = course.get(i);
                double grad = seg.averageGradient() / 100.0;
                double speed = speedService.steadyStateSpeed(balanced[i], grad, seg.startElevation(),
                        env.withWind(headwinds[i]));
                times[i] = seg.length() / Math.max(speed, MIN_SPEED_MS);
            }

            double np = PacingUtils.normalizedPower(balanced, times);
            if (np <= 0) {
                break;
            }
            double scale = gtp / np;

            if (Math.abs(scale - 1.0) < BUDGET_CONVERGENCE) {
                break;
            }

            for (int i = 0; i < n; i++) {
                balanced[i] *= scale;
                balanced[i] = clampPower(balanced[i], gtp);
            }
        }

        return balanced;
    }

    private void smoothTransitions(double[] powers, double gtp) {
        int n = powers.length;

        // Forward pass
        for (int i = 1; i < n; i++) {
            double lo = powers[i - 1] * (1.0 - MAX_POWER_DELTA_RATIO);
            double hi = powers[i - 1] * (1.0 + MAX_POWER_DELTA_RATIO);
            powers[i] = Math.max(lo, Math.min(powers[i], hi));
        }

        // Backward pass
        for (int i = n - 2; i >= 0; i--) {
            double lo = powers[i + 1] * (1.0 - MAX_POWER_DELTA_RATIO);
            double hi = powers[i + 1] * (1.0 + MAX_POWER_DELTA_RATIO);
            powers[i] = Math.max(lo, Math.min(powers[i], hi));
        }

        // Re-clamp after smoothing
        for (int i = 0; i < n; i++) {
            powers[i] = clampPower(powers[i], gtp);
        }
    }

    private List<PacingSegment> buildOutputSegments(double[] powers, List<CourseSegment> course, int ftp,
                                                     AthleteProfile profile, BikeEnvironment baseEnv,
                                                     double[] headwinds, boolean windy) {
        int n = course.size();
        List<PacingSegment> result = new ArrayList<>();
        double fatigue = 0.0;
        double cumulativeTime = 0.0;
        int lastNutritionMinute = 0;
        double entrySpeed = Double.NaN;

        for (int i = 0; i < n; i++) {
            CourseSegment seg = course.get(i);
            BikeEnvironment env = baseEnv.withWind(headwinds[i]);
            double power = powers[i];
            double gradient = seg.averageGradient() / 100.0;

            // First segment: use its own steady-state as entry speed
            if (Double.isNaN(entrySpeed)) {
                entrySpeed = speedService.steadyStateSpeed(power, gradient, seg.startElevation(), env);
            }

            BikeSpeedService.SpeedResult speedResult = speedService.computeSegmentSpeed(
                    power, gradient, seg.startElevation(), entrySpeed, seg.length(), env);

            double speed = Math.max(speedResult.effectiveSpeed(), MIN_SPEED_MS);
            entrySpeed = speedResult.exitSpeed();

        double speedKmh = Math.round(speed * 3.6 * 10.0) / 10.0;
            double segmentTime = seg.length() / speed;

            double segmentTSS = (segmentTime / 3600.0) * Math.pow(power / ftp, 2) * 100.0;
            fatigue += segmentTSS / FATIGUE_DENOMINATOR;

            cumulativeTime += segmentTime;

            String nutrition = null;
            int currentMinute = (int) (cumulativeTime / 60.0);
            if (currentMinute - lastNutritionMinute >= NUTRITION_INTERVAL_MIN) {
                nutrition = PacingUtils.fuelSuggestion("BIKE", profile.nutritionPreference());
                lastNutritionMinute = currentMinute;
            }

            result.add(new PacingSegment(
                    seg.startDistance(), seg.endDistance(), "BIKE",
                    (int) Math.round(power), null, speedKmh,
                    Math.round(segmentTime * 10.0) / 10.0,
                    Math.round(fatigue * 1000.0) / 1000.0,
                    nutrition, seg.averageGradient(), seg.startElevation(),
                    windy ? Math.round(headwinds[i] * 3.6 * 10.0) / 10.0 : null
            ));
        }

        return result;
    }

    private double clampPower(double power, double gtp) {
        return Math.max(gtp * MIN_POWER_RATIO, Math.min(power, gtp * MAX_POWER_RATIO));
    }

    // ---- SUMMARY ----

    PacingSummary buildSummary(List<PacingSegment> segments, String targetBasis, Integer computedTarget) {
        double totalDist = segments.stream().mapToDouble(s -> s.endDistance() - s.startDistance()).sum();
        double totalTime = segments.stream().mapToDouble(PacingSegment::estimatedSegmentTime).sum();

        double weightedPowerSum = segments.stream()
                .mapToDouble(s -> s.targetPower() * s.estimatedSegmentTime()).sum();
        double avgPower = totalTime > 0 ? weightedPowerSum / totalTime : 0;
        double normalizedPower = PacingUtils.normalizedPower(
                segments.stream().mapToDouble(PacingSegment::targetPower).toArray(),
                segments.stream().mapToDouble(PacingSegment::estimatedSegmentTime).toArray());

        int totalMinutes = (int) (totalTime / 60.0);
        int carbsNeeded = (int) Math.round(totalTime / 3600.0 * CARBS_PER_HOUR);
        int calories = (int) (totalTime / 3600.0 * avgPower * KCAL_FACTOR);

        return new PacingSummary(
                Math.round(totalDist),
                Math.round(totalTime * 10.0) / 10.0,
                (int) Math.round(avgPower), null,
                calories,
                carbsNeeded + "g carbs over " + totalMinutes + " min (~80g/hr)",
                targetBasis,
                computedTarget,
                (int) Math.round(normalizedPower),
                averageHeadwindKmh(segments)
        );
    }

    /** Distance-weighted mean of the per-section head/tail wind (km/h), or {@code null} when no wind applied. */
    static Double averageHeadwindKmh(List<PacingSegment> segments) {
        double dist = 0;
        double sum = 0;
        for (PacingSegment s : segments) {
            if (s.headwindKmh() == null) continue;
            double len = s.endDistance() - s.startDistance();
            dist += len;
            sum += s.headwindKmh() * len;
        }
        return dist > 0 ? Math.round(sum / dist * 10.0) / 10.0 : null;
    }

    // ---- PHYSICS ----

    private static BikeAero getBikeAero(String bikeType) {
        return switch (bikeType != null ? bikeType : "ROAD_AERO") {
            case "TT"        -> new BikeAero(0.24, 0.004);
            case "ROAD_AERO" -> new BikeAero(0.28, 0.005);
            default          -> new BikeAero(0.32, 0.005);
        };
    }

}
