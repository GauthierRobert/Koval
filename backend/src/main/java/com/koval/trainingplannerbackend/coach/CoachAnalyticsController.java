package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.goal.RaceGoalResponse;
import com.koval.trainingplannerbackend.goal.RaceGoalService;
import com.koval.trainingplannerbackend.training.history.AnalyticsService;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.PmcService;
import com.koval.trainingplannerbackend.training.history.PmcSport;
import com.koval.trainingplannerbackend.training.history.SessionService;
import com.koval.trainingplannerbackend.training.metrics.PowerCurveService;
import org.springframework.data.domain.PageRequest;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/coach")
public class CoachAnalyticsController {

    private final CoachService coachService;
    private final SessionService sessionService;
    private final PmcService pmcService;
    private final RaceGoalService raceGoalService;
    private final PowerCurveService powerCurveService;

    public CoachAnalyticsController(CoachService coachService,
                                    SessionService sessionService,
                                    PmcService pmcService,
                                    RaceGoalService raceGoalService,
                                    PowerCurveService powerCurveService) {
        this.coachService = coachService;
        this.sessionService = sessionService;
        this.pmcService = pmcService;
        this.raceGoalService = raceGoalService;
        this.powerCurveService = powerCurveService;
    }

    @GetMapping("/athletes/{athleteId}/sessions")
    public ResponseEntity<List<CompletedSession>> getAthleteSessions(
            @PathVariable String athleteId,
            @RequestParam(defaultValue = "50") int limit,
            @RequestParam(defaultValue = "0") int page) {
        String coachId = SecurityUtils.getCurrentUserId();
        if (!coachService.isCoachOfAthlete(coachId, athleteId)) return ResponseEntity.notFound().build();
        // Cap to protect against accidental huge fetches; CompletedSession includes full powerCurve maps
        int safeLimit = Math.min(Math.max(limit, 1), 200);
        return ResponseEntity.ok(
                sessionService.listSessions(athleteId, PageRequest.of(Math.max(page, 0), safeLimit)).getContent());
    }

    @GetMapping("/athletes/{athleteId}/pmc")
    public ResponseEntity<List<AnalyticsService.PmcDataPoint>> getAthletePmc(
            @PathVariable String athleteId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) String sport,
            @RequestParam(defaultValue = "0") int forecastDays) {
        String coachId = SecurityUtils.getCurrentUserId();
        if (!coachService.isCoachOfAthlete(coachId, athleteId)) return ResponseEntity.notFound().build();
        return ResponseEntity.ok(pmcService.getPmc(athleteId, from, to, PmcSport.fromString(sport), forecastDays));
    }

    @GetMapping("/athletes/{athleteId}/goals")
    public ResponseEntity<List<RaceGoalResponse>> getAthleteGoals(@PathVariable String athleteId) {
        String coachId = SecurityUtils.getCurrentUserId();
        if (!coachService.isCoachOfAthlete(coachId, athleteId)) return ResponseEntity.notFound().build();
        return ResponseEntity.ok(raceGoalService.getGoalsForAthlete(athleteId));
    }

    @GetMapping("/athletes/{athleteId}/volume")
    public ResponseEntity<List<PowerCurveService.VolumeEntry>> getAthleteVolume(
            @PathVariable String athleteId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "week") String groupBy) {
        String coachId = SecurityUtils.getCurrentUserId();
        if (!coachService.isCoachOfAthlete(coachId, athleteId)) return ResponseEntity.notFound().build();
        return ResponseEntity.ok(powerCurveService.computeVolume(athleteId, from, to, groupBy));
    }
}
