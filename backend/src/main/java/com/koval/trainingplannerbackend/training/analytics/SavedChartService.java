package com.koval.trainingplannerbackend.training.analytics;

import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.training.analytics.dto.SavedChartRequest;
import com.koval.trainingplannerbackend.training.analytics.dto.SavedChartResponse;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.Set;

/** The explorer charts an athlete keeps. Every operation is scoped to the caller. */
@Service
public class SavedChartService {

    /** Keeps the list short enough to scan; older charts can be deleted. */
    static final int MAX_CHARTS_PER_USER = 30;
    static final Set<String> SPORTS = Set.of("CYCLING", "RUNNING", "SWIMMING", "BRICK");

    private final SavedChartRepository repository;

    public SavedChartService(SavedChartRepository repository) {
        this.repository = repository;
    }

    public List<SavedChartResponse> list(String userId) {
        return repository.findByUserIdOrderByCreatedAtAsc(userId).stream().map(SavedChartResponse::from).toList();
    }

    public SavedChartResponse create(String userId, SavedChartRequest request) {
        if (repository.countByUserId(userId) >= MAX_CHARTS_PER_USER) {
            throw new ValidationException("You can keep at most " + MAX_CHARTS_PER_USER + " charts",
                    "TOO_MANY_SAVED_CHARTS");
        }
        requireMetric(request.metric());
        boolean scatter = request.chartType() == ExplorerChartType.SCATTER;
        if (scatter) requireMetric(request.xMetric());
        List<String> sports = request.sports() == null ? List.of()
                : request.sports().stream().map(String::toUpperCase).distinct().toList();
        if (!SPORTS.containsAll(sports)) {
            throw new ValidationException("Unknown sport in " + sports, "INVALID_SPORT");
        }

        SavedChart chart = new SavedChart();
        chart.setUserId(userId);
        chart.setName(request.name().trim());
        chart.setChartType(request.chartType());
        chart.setMetric(request.metric());
        chart.setXMetric(scatter ? request.xMetric() : null);
        chart.setSports(sports);
        chart.setRangeDays(request.rangeDays());
        chart.setRaceFilter(request.raceFilter() == null ? RaceFilter.ALL : request.raceFilter());
        chart.setCreatedAt(Instant.now());
        return SavedChartResponse.from(repository.save(chart));
    }

    public void delete(String userId, String chartId) {
        SavedChart chart = repository.findById(chartId)
                .filter(c -> userId.equals(c.getUserId()))
                .orElseThrow(() -> new ResourceNotFoundException("SavedChart", chartId));
        repository.delete(chart);
    }

    private static void requireMetric(String key) {
        if (key == null || ExplorerMetric.byKey(key).isEmpty()) {
            throw new ValidationException("Unknown metric '" + key + "'", "UNKNOWN_METRIC");
        }
    }
}
