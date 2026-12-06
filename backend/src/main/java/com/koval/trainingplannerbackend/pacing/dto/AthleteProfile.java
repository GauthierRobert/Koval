package com.koval.trainingplannerbackend.pacing.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record AthleteProfile(
        Integer ftp,
        Integer weightKg,
        Integer thresholdPaceSec,
        Integer swimCssSec,
        /**
         * Fatigue resistance factor (0.0–1.0, 0.5 = neutral). Run: scales the late-race pace fade.
         * Bike: shifts the computed target power on long courses (durable riders hold a higher %FTP).
         * Defaults to the value derived from the athlete's Fatigue Resistance Index when not sent.
         */
        Double fatigueResistance,
        String nutritionPreference,
        Integer targetPowerWatts,
        Integer targetPaceSecPerKm,
        Integer swimDistanceM,
        Integer targetSwimPaceSecPer100m,
        String bikeType,
        /**
         * Race-day wind speed (km/h). Bike only. With {@link #windDirectionDeg} it is resolved into a head/tail
         * component per section; without it, converted to an equivalent constant headwind (any direction).
         */
        Double windSpeedKmh,
        /** Direction the wind blows FROM (degrees, 0 = north, 90 = east; meteorological convention). Optional. */
        Double windDirectionDeg
) {
    public static final double NEUTRAL_FATIGUE_RESISTANCE = 0.5;

    /** Profile without wind (most callers). */
    public AthleteProfile(Integer ftp, Integer weightKg, Integer thresholdPaceSec, Integer swimCssSec,
                          Double fatigueResistance, String nutritionPreference, Integer targetPowerWatts,
                          Integer targetPaceSecPerKm, Integer swimDistanceM, Integer targetSwimPaceSecPer100m,
                          String bikeType) {
        this(ftp, weightKg, thresholdPaceSec, swimCssSec, fatigueResistance, nutritionPreference,
                targetPowerWatts, targetPaceSecPerKm, swimDistanceM, targetSwimPaceSecPer100m, bikeType, null, null);
    }

    /** Profile with a wind speed but no direction (equivalent-headwind model). */
    public AthleteProfile(Integer ftp, Integer weightKg, Integer thresholdPaceSec, Integer swimCssSec,
                          Double fatigueResistance, String nutritionPreference, Integer targetPowerWatts,
                          Integer targetPaceSecPerKm, Integer swimDistanceM, Integer targetSwimPaceSecPer100m,
                          String bikeType, Double windSpeedKmh) {
        this(ftp, weightKg, thresholdPaceSec, swimCssSec, fatigueResistance, nutritionPreference,
                targetPowerWatts, targetPaceSecPerKm, swimDistanceM, targetSwimPaceSecPer100m, bikeType,
                windSpeedKmh, null);
    }

    /**
     * Merge user defaults into this profile, filling any null fields.
     */
    public AthleteProfile withDefaults(Integer defaultFtp, Integer defaultWeightKg,
                                       Integer defaultThresholdPace, Integer defaultSwimCss,
                                       double defaultFatigueResistance) {
        return new AthleteProfile(
                ftp != null ? ftp : defaultFtp,
                weightKg != null ? weightKg : defaultWeightKg,
                thresholdPaceSec != null ? thresholdPaceSec : defaultThresholdPace,
                swimCssSec != null ? swimCssSec : defaultSwimCss,
                fatigueResistance != null ? fatigueResistance : defaultFatigueResistance,
                nutritionPreference != null ? nutritionPreference : "MIXED",
                targetPowerWatts,
                targetPaceSecPerKm,
                swimDistanceM,
                targetSwimPaceSecPer100m,
                bikeType != null ? bikeType : "ROAD_AERO",
                windSpeedKmh,
                windDirectionDeg
        );
    }

    /** Same profile with the computed bike power / run pace targets. */
    public AthleteProfile withTargets(Integer power, Integer paceSecPerKm) {
        return new AthleteProfile(ftp, weightKg, thresholdPaceSec, swimCssSec, fatigueResistance,
                nutritionPreference, power, paceSecPerKm, swimDistanceM, targetSwimPaceSecPer100m,
                bikeType, windSpeedKmh, windDirectionDeg);
    }
}
