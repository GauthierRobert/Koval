package com.koval.trainingplannerbackend.training.running.dto;

import java.time.LocalDate;

/**
 * Predicted race time, extrapolated with Riegel's formula (T2 = T1 × (D2/D1)^1.06) from the best
 * effort closest in distance.
 *
 * @param race                 FIVE_K, TEN_K, HALF_MARATHON or MARATHON
 * @param distanceMeters       race distance
 * @param timeSeconds          predicted finish time
 * @param paceSecondsPerKm     predicted average pace
 * @param basisDurationSeconds duration of the effort the prediction comes from
 * @param basisDistanceMeters  distance of that effort
 * @param basisDate            day of that effort
 * @param confidence           HIGH (effort within 2× the race distance), MEDIUM (within 4×), LOW
 */
public record RacePrediction(String race, double distanceMeters, int timeSeconds, int paceSecondsPerKm,
                             int basisDurationSeconds, double basisDistanceMeters, LocalDate basisDate,
                             String confidence) {
}
