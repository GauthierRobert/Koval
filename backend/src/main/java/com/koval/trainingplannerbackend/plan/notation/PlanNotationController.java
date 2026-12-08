package com.koval.trainingplannerbackend.plan.notation;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.training.notation.dto.NotationImportRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Plan notation: preview a multi-week plan written as text, and create it. */
@RestController
@RequestMapping("/api/plans/notation")
public class PlanNotationController {

    private final PlanNotationService planNotationService;

    public PlanNotationController(PlanNotationService planNotationService) {
        this.planNotationService = planNotationService;
    }

    /** What the plan would create, with per-line errors. Creates nothing. */
    @PostMapping("/preview")
    public ResponseEntity<PlanPreviewResponse> preview(@Valid @RequestBody NotationImportRequest request) {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(planNotationService.preview(request.text(), userId));
    }

    /**
     * Creates the plan's new workouts and a DRAFT plan, linked to {@code goalId} when given; 400 with the
     * line errors when the text is invalid, 403/404 when the goal is not the caller's.
     */
    @PostMapping
    public ResponseEntity<PlanImportResponse> create(@Valid @RequestBody PlanNotationImportRequest request) {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(planNotationService.create(request.text(), request.groupIds(), request.goalId(), userId));
    }
}
