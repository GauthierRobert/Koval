package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.coach.CoachService;
import com.koval.trainingplannerbackend.coach.ScheduledWorkout;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutAccessService;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutService;
import com.koval.trainingplannerbackend.training.TrainingService;
import com.koval.trainingplannerbackend.training.model.Training;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * MCP tool adapter for scheduling operations (self-assign, mark complete, etc.).
 */
@Service
public class McpSchedulingTools {

    private final CoachService coachService;
    private final ScheduledWorkoutService scheduledWorkoutService;
    private final TrainingService trainingService;
    private final McpAccessResolver accessResolver;
    private final ScheduledWorkoutAccessService scheduledWorkoutAccessService;

    public McpSchedulingTools(CoachService coachService,
                              ScheduledWorkoutService scheduledWorkoutService,
                              TrainingService trainingService,
                              McpAccessResolver accessResolver,
                              ScheduledWorkoutAccessService scheduledWorkoutAccessService) {
        this.scheduledWorkoutAccessService = scheduledWorkoutAccessService;
        this.coachService = coachService;
        this.scheduledWorkoutService = scheduledWorkoutService;
        this.trainingService = trainingService;
        this.accessResolver = accessResolver;
    }

    @Tool(description = "Schedule a training workout for yourself on a specific date. The training must exist first (use listTrainings or createTraining).")
    public ScheduleSummary scheduleTraining(
            @ToolParam(description = "Training ID to schedule") String trainingId,
            @ToolParam(description = "Date to schedule on (YYYY-MM-DD)") LocalDate date,
            @ToolParam(required = false, description = "Optional notes for this scheduled workout") String notes) {
        String userId = SecurityUtils.getCurrentUserId();
        ScheduledWorkout sw = coachService.selfAssignTraining(userId, trainingId, date, notes);
        String title = trainingService.getTrainingById(trainingId).getTitle();
        return ScheduleSummary.from(sw, title);
    }

    @Tool(description = "Get scheduled workouts within a date range. Returns all planned, completed, and skipped workouts for the period. Omit athleteId for your own schedule; pass a coached athlete's id to read theirs (requires COACH role and a coaching relationship).")
    public List<ScheduleSummary> getSchedule(
            @ToolParam(description = "Start date inclusive (YYYY-MM-DD)") LocalDate from,
            @ToolParam(description = "End date inclusive (YYYY-MM-DD)") LocalDate to,
            @ToolParam(required = false, description = "Coached athlete's user ID. Omit/null for your own schedule.") String athleteId) {
        String userId = accessResolver.resolve(athleteId).subjectId();
        List<ScheduledWorkout> workouts = scheduledWorkoutService.getAthleteSchedule(userId, from, to);
        // One block-free query for all titles instead of a full training load per workout.
        Map<String, String> titles = trainingService.titlesById(
                workouts.stream().map(ScheduledWorkout::getTrainingId).toList());
        return workouts.stream()
                .map(sw -> ScheduleSummary.from(sw, sw.getTrainingId() == null
                        ? "Unknown" : titles.getOrDefault(sw.getTrainingId(), "Unknown")))
                .toList();
    }

    @Tool(description = "Move a scheduled workout to a different date. The status (PENDING/COMPLETED/SKIPPED) is preserved.")
    public ScheduleSummary rescheduleWorkout(
            @ToolParam(description = "Scheduled workout ID") String scheduledWorkoutId,
            @ToolParam(description = "New date (YYYY-MM-DD)") LocalDate newDate) {
        if (newDate == null) return null;
        scheduledWorkoutAccessService.requireAccessible(SecurityUtils.getCurrentUserId(), scheduledWorkoutId);
        ScheduledWorkout sw = scheduledWorkoutService.reschedule(scheduledWorkoutId, newDate);
        return ScheduleSummary.from(sw, resolveTitle(sw.getTrainingId()));
    }

    @Tool(description = "Permanently delete a scheduled workout from the calendar (un-assign). Use this when the user wants to cancel a planned session entirely. To just record skipping it, use markSkipped instead.")
    public String unassignWorkout(
            @ToolParam(description = "Scheduled workout ID to remove") String scheduledWorkoutId) {
        scheduledWorkoutAccessService.requireAccessible(SecurityUtils.getCurrentUserId(), scheduledWorkoutId);
        // Goes through CoachService so connected platforms (Garmin, Nolio, ...) get the cancel event.
        coachService.unassignTraining(scheduledWorkoutId);
        return "Scheduled workout removed.";
    }

    @Tool(description = "Get full detail of a single scheduled workout: id, training id, resolved training title, scheduled date, status, notes.")
    public ScheduleSummary getScheduledWorkoutDetail(
            @ToolParam(description = "Scheduled workout ID") String scheduledWorkoutId) {
        ScheduledWorkout sw = scheduledWorkoutAccessService.requireAccessible(
                SecurityUtils.getCurrentUserId(), scheduledWorkoutId);
        return ScheduleSummary.from(sw, resolveTitle(sw.getTrainingId()));
    }

    private String resolveTitle(String trainingId) {
        if (trainingId == null) return "Unknown";
        try {
            return trainingService.getTrainingById(trainingId).getTitle();
        } catch (Exception e) {
            return "Unknown";
        }
    }

    public record ScheduleSummary(String id, String trainingId, String title, String date, String status, String notes) {
        public static ScheduleSummary from(ScheduledWorkout sw, String title) {
            return new ScheduleSummary(
                    sw.getId(), sw.getTrainingId(), title,
                    sw.getScheduledDate() != null ? sw.getScheduledDate().toString() : null,
                    sw.getStatus() != null ? sw.getStatus().name() : null,
                    sw.getNotes());
        }
    }
}
