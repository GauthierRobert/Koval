package com.koval.trainingplannerbackend.training.analytics;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.training.analytics.dto.ExplorerResponse;
import com.koval.trainingplannerbackend.training.analytics.dto.SavedChartRequest;
import com.koval.trainingplannerbackend.training.analytics.dto.SavedChartResponse;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/** The metric explorer: the caller's sessions with every metric, and the charts they keep. */
@RestController
@RequestMapping("/api/analytics/explorer")
public class AnalyticsExplorerController {

    private final ExplorerService explorerService;
    private final SavedChartService savedChartService;

    public AnalyticsExplorerController(ExplorerService explorerService, SavedChartService savedChartService) {
        this.explorerService = explorerService;
        this.savedChartService = savedChartService;
    }

    /** Every session completed between the two days (inclusive) with the metrics it has. */
    @GetMapping("/sessions")
    public ResponseEntity<ExplorerResponse> getSessions(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return ResponseEntity.ok(explorerService.sessions(SecurityUtils.getCurrentUserId(), from, to));
    }

    @GetMapping("/charts")
    public ResponseEntity<List<SavedChartResponse>> listCharts() {
        return ResponseEntity.ok(savedChartService.list(SecurityUtils.getCurrentUserId()));
    }

    @PostMapping("/charts")
    public ResponseEntity<SavedChartResponse> saveChart(@Valid @RequestBody SavedChartRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(savedChartService.create(SecurityUtils.getCurrentUserId(), request));
    }

    @DeleteMapping("/charts/{chartId}")
    public ResponseEntity<Void> deleteChart(@PathVariable String chartId) {
        savedChartService.delete(SecurityUtils.getCurrentUserId(), chartId);
        return ResponseEntity.noContent().build();
    }
}
