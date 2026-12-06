package com.koval.trainingplannerbackend.training.analytics.dto;

import com.koval.trainingplannerbackend.training.analytics.ExplorerChartType;
import com.koval.trainingplannerbackend.training.analytics.RaceFilter;
import com.koval.trainingplannerbackend.training.analytics.SavedChart;

import java.time.Instant;
import java.util.List;

/** A chart the athlete kept from the explorer. */
public record SavedChartResponse(String id, String name, ExplorerChartType chartType, String metric,
                                 String xMetric, List<String> sports, int rangeDays, RaceFilter raceFilter,
                                 Instant createdAt) {

    public static SavedChartResponse from(SavedChart chart) {
        return new SavedChartResponse(chart.getId(), chart.getName(), chart.getChartType(), chart.getMetric(),
                chart.getXMetric(), chart.getSports() == null ? List.of() : chart.getSports(),
                chart.getRangeDays(), chart.getRaceFilter() == null ? RaceFilter.ALL : chart.getRaceFilter(),
                chart.getCreatedAt());
    }
}
