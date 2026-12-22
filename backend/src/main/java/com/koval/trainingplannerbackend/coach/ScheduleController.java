package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.config.DateRangeGuard;
import com.koval.trainingplannerbackend.club.dto.CalendarClubSessionResponse;
import com.koval.trainingplannerbackend.club.session.ClubSessionService;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/schedule")
public class ScheduleController {

    private final ScheduledWorkoutService scheduledWorkoutService;
    private final ScheduleService scheduleService;
    private final ScheduledWorkoutEnrichmentService enrichmentService;
    private final ClubSessionService clubSessionService;
    private final ScheduledWorkoutAccessService accessService;
    private final WorkoutFeedbackService feedbackService;

    public ScheduleController(ScheduledWorkoutService scheduledWorkoutService,
            ScheduleService scheduleService,
            ScheduledWorkoutEnrichmentService enrichmentService,
            ClubSessionService clubSessionService,
            ScheduledWorkoutAccessService accessService,
            WorkoutFeedbackService feedbackService) {
        this.accessService = accessService;
        this.feedbackService = feedbackService;
        this.scheduledWorkoutService = scheduledWorkoutService;
        this.scheduleService = scheduleService;
        this.enrichmentService = enrichmentService;
        this.clubSessionService = clubSessionService;
    }

    @PostMapping
    public ResponseEntity<ScheduledWorkoutResponse> scheduleWorkout(
            @Valid @RequestBody ScheduleRequest request) {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(scheduleService.scheduleWorkout(userId, request));
    }

    @GetMapping
    public ResponseEntity<List<ScheduledWorkoutResponse>> getMySchedule(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate start,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate end,
            @RequestParam(defaultValue = "false") boolean includeClubSessions) {
        DateRangeGuard.requireValidRange(start, end);
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(scheduleService.getMySchedule(userId, start, end, includeClubSessions));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteScheduledWorkout(@PathVariable String id) {
        String userId = SecurityUtils.getCurrentUserId();
        scheduleService.deleteScheduledWorkout(userId, id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/complete")
    public ResponseEntity<ScheduledWorkoutResponse> markCompleted(@PathVariable String id) {
        accessService.requireAccessible(SecurityUtils.getCurrentUserId(), id);
        ScheduledWorkout updated = scheduleService.markCompleted(id);
        return ResponseEntity.ok(enrichmentService.enrichSingle(updated));
    }

    @PatchMapping("/{id}/reschedule")
    public ResponseEntity<ScheduledWorkoutResponse> rescheduleWorkout(
            @PathVariable String id,
            @Valid @RequestBody ScheduleRequest body) {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(scheduleService.rescheduleWorkout(userId, id, body.scheduledDate()));
    }

    @PostMapping("/{id}/skip")
    public ResponseEntity<ScheduledWorkoutResponse> markSkipped(@PathVariable String id) {
        accessService.requireAccessible(SecurityUtils.getCurrentUserId(), id);
        ScheduledWorkout updated = scheduledWorkoutService.markSkipped(id);
        return ResponseEntity.ok(enrichmentService.enrichSingle(updated));
    }

    /** Takes back a skip: the workout is planned again (MISSED when it is overdue). */
    @PostMapping("/{id}/unskip")
    public ResponseEntity<ScheduledWorkoutResponse> unskipWorkout(@PathVariable String id) {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(scheduleService.unskipWorkout(userId, id));
    }

    /** The athlete's feedback on one of their workouts (feeling 1–5, RPE 1–10, comment). */
    @PutMapping("/{id}/feedback")
    public ResponseEntity<ScheduledWorkoutResponse> saveFeedback(
            @PathVariable String id,
            @RequestBody WorkoutFeedbackService.FeedbackRequest body) {
        ScheduledWorkout updated = feedbackService.saveFeedback(SecurityUtils.getCurrentUserId(), id, body);
        return ResponseEntity.ok(enrichmentService.enrichSingle(updated));
    }

    @GetMapping("/club-sessions")
    public ResponseEntity<List<CalendarClubSessionResponse>> getMyClubSessions(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate start,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate end) {
        DateRangeGuard.requireValidRange(start, end);
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(clubSessionService.getMyClubSessionsForCalendar(userId, start, end));
    }
}
