package com.koval.trainingplannerbackend.wellness.dto;

/**
 * Mean of each wellness field over a window; a field is null when no entry in the window has it.
 *
 * @param entries number of logged days in the window
 */
public record WellnessAverages(
        int entries,
        Double hrvRmssd,
        Double restingHr,
        Double sleepHours,
        Double sleepQuality,
        Double fatigue,
        Double soreness,
        Double stress,
        Double mood
) {}
