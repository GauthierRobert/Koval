package com.koval.trainingplannerbackend.training.analytics.dto;

import java.util.List;

/** Durability levels of one month ({@code YYYY-MM}). */
public record DurabilityMonth(String month, List<DurabilityLevel> levels) {}
