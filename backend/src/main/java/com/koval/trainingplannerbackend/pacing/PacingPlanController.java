package com.koval.trainingplannerbackend.pacing;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.pacing.dto.SavePacingPlanRequest;
import com.koval.trainingplannerbackend.pacing.dto.SavedPacingPlanDto;
import jakarta.validation.Valid;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.util.List;

/** Saved pacing plans of the current athlete. */
@RestController
@RequestMapping("/api/pacing/plans")
public class PacingPlanController {

    private static final MediaType TEXT_CSV = new MediaType("text", "csv", StandardCharsets.UTF_8);

    private final PacingPlanService planService;

    public PacingPlanController(PacingPlanService planService) {
        this.planService = planService;
    }

    @PostMapping
    public ResponseEntity<SavedPacingPlanDto> save(@Valid @RequestBody SavePacingPlanRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(planService.save(SecurityUtils.getCurrentUserId(), request));
    }

    @GetMapping
    public ResponseEntity<List<SavedPacingPlanDto>> list() {
        return ResponseEntity.ok(planService.list(SecurityUtils.getCurrentUserId()));
    }

    @GetMapping("/{id}")
    public ResponseEntity<SavedPacingPlanDto> get(@PathVariable String id) {
        return ResponseEntity.ok(planService.get(SecurityUtils.getCurrentUserId(), id));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable String id) {
        planService.delete(SecurityUtils.getCurrentUserId(), id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{id}/export.csv")
    public ResponseEntity<String> exportCsv(@PathVariable String id) {
        PacingPlanService.CsvExport export = planService.exportCsv(SecurityUtils.getCurrentUserId(), id);
        return ResponseEntity.ok()
                .contentType(TEXT_CSV)
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(export.fileName()).build().toString())
                .body(export.content());
    }
}
