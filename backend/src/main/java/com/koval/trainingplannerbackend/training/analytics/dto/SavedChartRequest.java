package com.koval.trainingplannerbackend.training.analytics.dto;

import com.koval.trainingplannerbackend.training.analytics.ExplorerChartType;
import com.koval.trainingplannerbackend.training.analytics.RaceFilter;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * An explorer chart to keep.
 *
 * @param name      label shown in the athlete's chart list
 * @param chartType how the metric is drawn
 * @param metric    the charted metric key (y axis of a trend or scatter, value of a distribution)
 * @param xMetric   the x axis metric of a scatter; ignored for other types
 * @param sports    sports kept; empty keeps every sport
 * @param rangeDays how many days back from today the chart reads
 * @param raceFilter which sessions to keep regarding races
 */
public record SavedChartRequest(@NotBlank @Size(max = 80) String name,
                                @NotNull ExplorerChartType chartType,
                                @NotBlank String metric,
                                String xMetric,
                                @Size(max = 4) List<String> sports,
                                @NotNull @Min(7) @Max(1100) Integer rangeDays,
                                RaceFilter raceFilter) {}
