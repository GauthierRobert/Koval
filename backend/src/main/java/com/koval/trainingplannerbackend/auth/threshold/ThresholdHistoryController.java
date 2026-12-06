package com.koval.trainingplannerbackend.auth.threshold;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.coach.CoachService;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** Dated threshold history of the caller, or of one of their athletes for a coach. */
@RestController
@RequestMapping("/api/thresholds")
public class ThresholdHistoryController {

    private final ThresholdHistoryService historyService;
    private final CoachService coachService;

    public ThresholdHistoryController(ThresholdHistoryService historyService, CoachService coachService) {
        this.historyService = historyService;
        this.coachService = coachService;
    }

    @GetMapping("/history")
    public ResponseEntity<List<ThresholdHistoryService.ThresholdHistoryItem>> getHistory(
            @RequestParam(required = false) String athleteId) {
        String userId = SecurityUtils.getCurrentUserId();
        String subjectId = athleteId == null || athleteId.isBlank() ? userId : athleteId;
        if (!subjectId.equals(userId) && !coachService.isCoachOfAthlete(userId, subjectId)) {
            throw new ForbiddenOperationException("Not a coach of this athlete", "NOT_COACH_OF_ATHLETE");
        }
        return ResponseEntity.ok(historyService.getHistory(subjectId));
    }
}
