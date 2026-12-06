package com.koval.trainingplannerbackend.wellness.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

/** Values logged for one day. Every field is optional; the date comes from the URL. */
public record WellnessEntryRequest(
        @DecimalMin("1") @DecimalMax("300") Double hrvRmssd,
        @Min(25) @Max(130) Integer restingHr,
        @DecimalMin("0") @DecimalMax("24") Double sleepHours,
        @Min(1) @Max(5) Integer sleepQuality,
        @Min(1) @Max(5) Integer fatigue,
        @Min(1) @Max(5) Integer soreness,
        @Min(1) @Max(5) Integer stress,
        @Min(1) @Max(5) Integer mood,
        @Size(max = 1000) String notes
) {}
