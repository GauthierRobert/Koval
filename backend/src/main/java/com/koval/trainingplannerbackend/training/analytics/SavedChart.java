package com.koval.trainingplannerbackend.training.analytics;

import lombok.Getter;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.List;

/** An explorer chart an athlete kept, to open again in one click. */
@Getter
@Setter
@Document(collection = "analytics_saved_charts")
public class SavedChart {

    @Id
    private String id;

    @Indexed
    private String userId;

    private String name;
    private ExplorerChartType chartType;
    private String metric;
    private String xMetric;
    private List<String> sports;
    private int rangeDays;
    private RaceFilter raceFilter;
    private Instant createdAt;
}
