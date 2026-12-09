package com.koval.trainingplannerbackend.integration.sync;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** Manual sending of a scheduled workout to the athlete's connected apps (Garmin, Wahoo, Suunto, Nolio). */
@RestController
@RequestMapping("/api/schedule/{scheduledWorkoutId}/sync")
public class WorkoutSyncController {

    private final ManualWorkoutSyncService manualSyncService;

    public WorkoutSyncController(ManualWorkoutSyncService manualSyncService) {
        this.manualSyncService = manualSyncService;
    }

    @GetMapping
    public ResponseEntity<List<WorkoutSyncTargetResponse>> targets(@PathVariable String scheduledWorkoutId) {
        return ResponseEntity.ok(manualSyncService.targets(SecurityUtils.getCurrentUserId(), scheduledWorkoutId));
    }

    @PostMapping("/{providerId}")
    public ResponseEntity<WorkoutSyncTargetResponse> send(@PathVariable String scheduledWorkoutId,
                                                          @PathVariable String providerId) {
        return ResponseEntity.ok(manualSyncService.send(SecurityUtils.getCurrentUserId(), scheduledWorkoutId,
                providerId));
    }
}
