package com.koval.trainingplannerbackend.plan.ai;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** "Generate a plan with AI": questionnaire answers in, plan notation and its preview out. */
@RestController
@RequestMapping("/api/plans/ai")
public class PlanGenerationController {

    private final PlanGenerationService generationService;

    public PlanGenerationController(PlanGenerationService generationService) {
        this.generationService = generationService;
    }

    /** One AI call; creates nothing. 429 past the daily limit, 502 when the AI fails. */
    @PostMapping("/generate")
    public ResponseEntity<PlanGenerationResponse> generate(@Valid @RequestBody PlanGenerationRequest request) {
        return ResponseEntity.ok(generationService.generate(request, SecurityUtils.getCurrentUserId()));
    }
}
