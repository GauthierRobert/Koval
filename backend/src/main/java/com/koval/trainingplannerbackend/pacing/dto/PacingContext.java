package com.koval.trainingplannerbackend.pacing.dto;

/**
 * Where the pacing defaults come from, so the UI can explain them and let the athlete override them.
 *
 * @param fatigueResistance       suggested fatigue-resistance factor (0–1)
 * @param fatigueResistanceSource {@code FRI} when derived from the athlete's power curve, else {@code DEFAULT} (0.5)
 * @param fri                     Fatigue Resistance Index (60-min / 5-min best power, last 90 days), when known
 * @param friLevel                excellent | good | moderate | developing, when known
 * @param windSpeedKmh            race-day mean forecast wind (km/h, 06:00–18:00 local), when known
 * @param windDirectionDeg        race-day mean forecast wind direction (degrees the wind blows FROM, 0 = north),
 *                                speed-weighted circular mean over the same window; null when unknown or variable
 * @param windSource              {@code FORECAST}, {@code UNAVAILABLE} (dated race, no forecast yet) or {@code NONE}
 * @param raceDate                race date (YYYY-MM-DD) the wind refers to, when a dated race was given
 */
public record PacingContext(
        double fatigueResistance,
        String fatigueResistanceSource,
        Double fri,
        String friLevel,
        Double windSpeedKmh,
        Double windDirectionDeg,
        String windSource,
        String raceDate
) {}
