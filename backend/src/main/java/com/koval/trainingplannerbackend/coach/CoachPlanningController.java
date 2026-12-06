package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/** Coach roster-level planning: weekly compliance, week copy and group assignment. */
@RestController
@RequestMapping("/api/coach")
public class CoachPlanningController {

    private final CoachComplianceService complianceService;
    private final CoachBulkScheduleService bulkScheduleService;

    public CoachPlanningController(CoachComplianceService complianceService,
                                   CoachBulkScheduleService bulkScheduleService) {
        this.complianceService = complianceService;
        this.bulkScheduleService = bulkScheduleService;
    }

    @GetMapping("/compliance")
    public ResponseEntity<CoachComplianceService.WeeklyComplianceResponse> getWeeklyCompliance(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate weekStart) {
        LocalDate day = weekStart != null ? weekStart : LocalDate.now();
        return ResponseEntity.ok(complianceService.getWeeklyCompliance(SecurityUtils.getCurrentUserId(), day));
    }

    @PostMapping("/schedule/copy-week")
    public ResponseEntity<CoachBulkScheduleService.CopyWeekResult> copyWeek(
            @RequestBody CoachBulkScheduleService.CopyWeekRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(bulkScheduleService.copyWeek(SecurityUtils.getCurrentUserId(), request));
    }

    @PostMapping("/assign-group")
    public ResponseEntity<List<ScheduledWorkout>> assignToGroup(
            @RequestBody CoachBulkScheduleService.AssignGroupRequest request) {
        return ResponseEntity.ok(bulkScheduleService.assignToGroup(SecurityUtils.getCurrentUserId(), request));
    }
}
