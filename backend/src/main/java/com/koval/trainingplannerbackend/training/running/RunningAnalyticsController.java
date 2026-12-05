package com.koval.trainingplannerbackend.training.running;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.training.running.dto.AerobicTrendResponse;
import com.koval.trainingplannerbackend.training.running.dto.PaceProfileResponse;
import com.koval.trainingplannerbackend.training.running.dto.ThresholdPaceResponse;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;

/** Running analytics across the caller's runs: pace profile, aerobic trend, threshold pace. */
@RestController
@RequestMapping("/api/sessions/running")
public class RunningAnalyticsController {

    private final RunningAnalyticsService runningAnalyticsService;

    public RunningAnalyticsController(RunningAnalyticsService runningAnalyticsService) {
        this.runningAnalyticsService = runningAnalyticsService;
    }

    /** Best efforts of the period against all-time ones, critical speed and race predictions. */
    @GetMapping("/pace-profile")
    public ResponseEntity<PaceProfileResponse> getPaceProfile(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(runningAnalyticsService.paceProfile(userId, from, to));
    }

    /** Efficiency of steady easy runs over the period, per run and per week, with its trend. */
    @GetMapping("/aerobic-trend")
    public ResponseEntity<AerobicTrendResponse> getAerobicTrend(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(runningAnalyticsService.aerobicTrend(userId, from, to));
    }

    /** Saves the period's critical-speed pace as the caller's threshold pace (400 if none). */
    @PostMapping("/threshold-pace")
    public ResponseEntity<ThresholdPaceResponse> applyThresholdPace(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(runningAnalyticsService.applyThresholdPace(userId, from, to));
    }
}
