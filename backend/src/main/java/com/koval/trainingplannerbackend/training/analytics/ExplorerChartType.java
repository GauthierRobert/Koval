package com.koval.trainingplannerbackend.training.analytics;

/** How the explorer draws a metric. */
public enum ExplorerChartType {
    /** The metric over time, one dot per session, with a rolling average. */
    TREND,
    /** One metric against another, one dot per session, with a fitted line. */
    SCATTER,
    /** How the metric's values spread, as a histogram. */
    DISTRIBUTION
}
