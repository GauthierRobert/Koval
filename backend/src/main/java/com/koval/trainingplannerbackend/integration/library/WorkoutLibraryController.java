package com.koval.trainingplannerbackend.integration.library;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** Sending a workout to the library of a connected app (Garmin, Wahoo, Suunto) without planning it. */
@RestController
@RequestMapping("/api/trainings/{trainingId}/send")
public class WorkoutLibraryController {

    private final WorkoutLibraryService libraryService;

    public WorkoutLibraryController(WorkoutLibraryService libraryService) {
        this.libraryService = libraryService;
    }

    @GetMapping
    public ResponseEntity<List<WorkoutLibraryTargetResponse>> targets(@PathVariable String trainingId) {
        return ResponseEntity.ok(libraryService.targets(SecurityUtils.getCurrentUserId(), trainingId));
    }

    @PostMapping("/{providerId}")
    public ResponseEntity<WorkoutLibraryTargetResponse> send(@PathVariable String trainingId,
                                                             @PathVariable String providerId) {
        return ResponseEntity.ok(libraryService.send(SecurityUtils.getCurrentUserId(), trainingId, providerId));
    }
}
