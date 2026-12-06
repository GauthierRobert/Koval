package com.koval.trainingplannerbackend.wellness;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.wellness.dto.WellnessEntryRequest;
import com.koval.trainingplannerbackend.wellness.dto.WellnessEntryResponse;
import com.koval.trainingplannerbackend.wellness.dto.WellnessTrendResponse;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/** Daily wellness log: the caller's own entries, plus read access for a coach of the athlete. */
@RestController
@RequestMapping("/api/wellness")
public class WellnessController {

    private final WellnessService wellnessService;

    public WellnessController(WellnessService wellnessService) {
        this.wellnessService = wellnessService;
    }

    @GetMapping
    public ResponseEntity<List<WellnessEntryResponse>> list(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(wellnessService.listEntries(userId, null, from, to));
    }

    @GetMapping("/trend")
    public ResponseEntity<WellnessTrendResponse> trend(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate asOf) {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(wellnessService.getTrend(userId, null, asOf));
    }

    @PutMapping("/{date}")
    public ResponseEntity<WellnessEntryResponse> upsert(
            @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @Valid @RequestBody WellnessEntryRequest request) {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(wellnessService.upsertEntry(userId, date, request));
    }

    @DeleteMapping("/{date}")
    public ResponseEntity<Void> delete(
            @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        String userId = SecurityUtils.getCurrentUserId();
        wellnessService.deleteEntry(userId, date);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/athletes/{athleteId}")
    public ResponseEntity<List<WellnessEntryResponse>> listForAthlete(
            @PathVariable String athleteId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(wellnessService.listEntries(userId, athleteId, from, to));
    }

    @GetMapping("/athletes/{athleteId}/trend")
    public ResponseEntity<WellnessTrendResponse> trendForAthlete(
            @PathVariable String athleteId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate asOf) {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(wellnessService.getTrend(userId, athleteId, asOf));
    }
}
