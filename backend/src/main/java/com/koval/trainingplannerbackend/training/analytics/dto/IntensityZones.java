package com.koval.trainingplannerbackend.training.analytics.dto;

import com.koval.trainingplannerbackend.training.analytics.IntensityModel;

import java.time.LocalDate;

/**
 * Time in the three intensity zones over a week (or the whole range when {@code weekStart} is null).
 *
 * @param weekStart         Monday of the week, null for the range total
 * @param z1Seconds         seconds below the first threshold
 * @param z2Seconds         seconds between the thresholds
 * @param z3Seconds         seconds above the second threshold
 * @param sessions          sessions counted
 * @param model             the distribution model, null when there is too little data or no clear model
 * @param polarizationIndex log10(Z1/Z2 × Z3 × 100) on time shares; null without data
 */
public record IntensityZones(LocalDate weekStart, long z1Seconds, long z2Seconds, long z3Seconds,
                             int sessions, IntensityModel model, Double polarizationIndex) {}
