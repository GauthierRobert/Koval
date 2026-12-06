package com.koval.trainingplannerbackend.pacing.dto;

public record PacingSummary(
        double totalDistance,
        double estimatedTotalTime,
        Integer averagePower,
        String averagePace,
        int totalCalories,
        String nutritionPlan,
        String targetBasis,
        Integer computedTarget,
        /** Bike only: normalized power of the plan (time-weighted 4th-power mean), the effort the target holds. */
        Integer normalizedPower,
        /** Bike only: distance-weighted mean head (+) / tail (-) wind over the leg, km/h; null when no wind. */
        Double averageHeadwindKmh
) {}
