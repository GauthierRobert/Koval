package com.koval.trainingplannerbackend.training.analytics;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.training.analytics.dto.CriticalPowerHistoryResponse;
import com.koval.trainingplannerbackend.training.analytics.dto.DurabilityResponse;
import com.koval.trainingplannerbackend.training.analytics.dto.IntensityDistributionResponse;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;

/** Trends across the caller's sessions: intensity distribution, critical power, durability. */
@RestController
@RequestMapping("/api/analytics")
public class PerformanceAnalyticsController {

    private final IntensityDistributionService intensityDistributionService;
    private final PowerTrendService powerTrendService;

    public PerformanceAnalyticsController(IntensityDistributionService intensityDistributionService,
                                          PowerTrendService powerTrendService) {
        this.intensityDistributionService = intensityDistributionService;
        this.powerTrendService = powerTrendService;
    }

    /** Weekly time in three intensity zones, on ride power (FTP) or on heart rate (LTHR). */
    @GetMapping("/intensity-distribution")
    public ResponseEntity<IntensityDistributionResponse> getIntensityDistribution(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "POWER") IntensityBasis basis) {
        return ResponseEntity.ok(intensityDistributionService.distribution(
                SecurityUtils.getCurrentUserId(), from, to, basis));
    }

    /** Critical power and W′ at the end of each month, from the best efforts of the 90 days before. */
    @GetMapping("/power/critical-power")
    public ResponseEntity<CriticalPowerHistoryResponse> getCriticalPowerHistory(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return ResponseEntity.ok(powerTrendService.criticalPowerHistory(SecurityUtils.getCurrentUserId(), from, to));
    }

    /** Best 5 and 20 minute power fresh and after 1000, 2000 and 3000 kJ, over the range and per month. */
    @GetMapping("/power/durability")
    public ResponseEntity<DurabilityResponse> getDurability(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return ResponseEntity.ok(powerTrendService.durability(SecurityUtils.getCurrentUserId(), from, to));
    }
}
