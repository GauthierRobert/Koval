package com.koval.trainingplannerbackend.wellness.dto;

import com.koval.trainingplannerbackend.wellness.WellnessEntry;

import java.time.LocalDate;

public record WellnessEntryResponse(
        String id,
        LocalDate date,
        Double hrvRmssd,
        Integer restingHr,
        Double sleepHours,
        Integer sleepQuality,
        Integer fatigue,
        Integer soreness,
        Integer stress,
        Integer mood,
        String notes
) {
    public static WellnessEntryResponse from(WellnessEntry e) {
        return new WellnessEntryResponse(e.getId(), e.getDate(), e.getHrvRmssd(), e.getRestingHr(),
                e.getSleepHours(), e.getSleepQuality(), e.getFatigue(), e.getSoreness(),
                e.getStress(), e.getMood(), e.getNotes());
    }
}
