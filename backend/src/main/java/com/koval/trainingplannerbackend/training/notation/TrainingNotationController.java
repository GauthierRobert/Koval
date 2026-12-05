package com.koval.trainingplannerbackend.training.notation;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.training.notation.dto.BatchImportResponse;
import com.koval.trainingplannerbackend.training.notation.dto.BatchPreviewResponse;
import com.koval.trainingplannerbackend.training.notation.dto.NotationImportRequest;
import com.koval.trainingplannerbackend.training.notation.dto.NotationParseRequest;
import com.koval.trainingplannerbackend.training.notation.dto.NotationParseResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Workout notation: parse one workout, preview and import a batch of workouts. */
@RestController
@RequestMapping("/api/trainings/notation")
public class TrainingNotationController {

    private final TrainingNotationService notationService;

    public TrainingNotationController(TrainingNotationService notationService) {
        this.notationService = notationService;
    }

    /** Parses one workout. Always 200: an invalid notation is reported in {@code error}. */
    @PostMapping("/parse")
    public ResponseEntity<NotationParseResponse> parse(@Valid @RequestBody NotationParseRequest request) {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(notationService.parse(request.notation(), request.sportType(), userId));
    }

    /** What the batch would create, with per-line errors. Creates nothing. */
    @PostMapping("/batch/preview")
    public ResponseEntity<BatchPreviewResponse> previewBatch(@Valid @RequestBody NotationImportRequest request) {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(notationService.previewBatch(request.text(), userId));
    }

    /** Creates every workout of the batch; 400 with the line errors and nothing created when any line is invalid. */
    @PostMapping("/batch")
    public ResponseEntity<BatchImportResponse> importBatch(@Valid @RequestBody NotationImportRequest request) {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(notationService.importBatch(request.text(), request.groupIds(), userId));
    }
}
