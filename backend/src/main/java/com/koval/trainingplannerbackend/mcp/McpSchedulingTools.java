package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.coach.CoachService;
import com.koval.trainingplannerbackend.coach.ScheduleService;
import com.koval.trainingplannerbackend.coach.ScheduledWorkout;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutAccessService;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutService;
import com.koval.trainingplannerbackend.coach.WorkoutFeedback;
import com.koval.trainingplannerbackend.coach.WorkoutFeedbackService;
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
    private final ScheduleService scheduleService;
    private final WorkoutFeedbackService feedbackService;

    public McpSchedulingTools(CoachService coachService,
                              ScheduledWorkoutService scheduledWorkoutService,
                              TrainingService trainingService,
                              McpAccessResolver accessResolver,
                              ScheduledWorkoutAccessService scheduledWorkoutAccessService,
                              ScheduleService scheduleService,
                              WorkoutFeedbackService feedbackService) {
        this.feedbackService = feedbackService;
        this.scheduledWorkoutAccessService = scheduledWorkoutAccessService;
        this.scheduleService = scheduleService;
        this.coachService = coachService;
        this.scheduledWorkoutService = scheduledWorkoutService;
        this.trainingService = trainingService;
        this.accessResolver = accessResolver;
    }

    @Tool(description = "Schedule a training workout for yourself on a specific date. The training must exist first (find it with queryTrainings or create it with createTraining). Returns the scheduled workout (id, date, status PENDING).")
    public ScheduleSummary scheduleTraining(
            @ToolParam(description = "Training ID to schedule") String trainingId,
            @ToolParam(description = "Date to schedule on (YYYY-MM-DD)") LocalDate date,
            @ToolParam(required = false, description = "Optional notes for this scheduled workout") String notes) {
        String userId = SecurityUtils.getCurrentUserId();
        ScheduledWorkout sw = coachService.selfAssignTraining(userId, trainingId, date, notes);
        String title = trainingService.getTrainingById(trainingId).getTitle();
        return ScheduleSummary.from(sw, title);
    }

    @Tool(description = "Get scheduled workouts within a date range. Returns all PENDING (planned), COMPLETED, SKIPPED and MISSED workouts for the period, with the athlete's feedback (feeling, RPE, comment) when given. Omit athleteId for your own schedule; pass a coached athlete's id to read theirs (requires COACH role and a coaching relationship).")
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

    @Tool(description = "Move a scheduled workout to a different date. The status (PENDING/COMPLETED/SKIPPED/MISSED) is preserved; MISSED is set automatically once a still-pending workout's day has passed.")
    public ScheduleSummary rescheduleWorkout(
            @ToolParam(description = "Scheduled workout ID") String scheduledWorkoutId,
            @ToolParam(description = "New date (YYYY-MM-DD)") LocalDate newDate) {
        if (newDate == null) return null;
        scheduledWorkoutAccessService.requireAccessible(SecurityUtils.getCurrentUserId(), scheduledWorkoutId);
        ScheduledWorkout sw = scheduledWorkoutService.reschedule(scheduledWorkoutId, newDate);
        return ScheduleSummary.from(sw, resolveTitle(sw.getTrainingId()));
    }

    @Tool(description = "Permanently delete a scheduled workout from the calendar (un-assign). Use this when the user wants to cancel a planned session entirely. To keep it on the calendar as not done, use markWorkoutSkipped instead.")
    public String unassignWorkout(
            @ToolParam(description = "Scheduled workout ID to remove") String scheduledWorkoutId) {
        scheduledWorkoutAccessService.requireAccessible(SecurityUtils.getCurrentUserId(), scheduledWorkoutId);
        // Goes through CoachService so connected platforms (Garmin, Nolio, ...) get the cancel event.
        coachService.unassignTraining(scheduledWorkoutId);
        return "Scheduled workout removed.";
    }

    @Tool(description = "Mark a scheduled workout as SKIPPED (the athlete did not do it). It stays on the "
            + "calendar and counts as skipped in plan progress. Works for your own workouts, or for a coached "
            + "athlete's (COACH with a coaching relationship). To remove it from the calendar instead, use "
            + "unassignWorkout. Returns the updated scheduled workout.")
    public ScheduleSummary markWorkoutSkipped(
            @ToolParam(description = "Scheduled workout ID (from getSchedule)") String scheduledWorkoutId) {
        scheduledWorkoutAccessService.requireAccessible(SecurityUtils.getCurrentUserId(), scheduledWorkoutId);
        ScheduledWorkout sw = scheduledWorkoutService.markSkipped(scheduledWorkoutId);
        return ScheduleSummary.from(sw, resolveTitle(sw.getTrainingId()));
    }

    @Tool(description = "Mark a scheduled workout as COMPLETED when it was done but no recorded activity "
            + "was matched to it. If a recorded session is already linked it is kept; otherwise Koval creates "
            + "a session from the planned workout (planned duration and TSS = Training Stress Score) and "
            + "updates the training load. To attach a real recorded session instead, use "
            + "linkSessionToScheduled. Works for your own workouts, or for a coached athlete's (COACH with a "
            + "coaching relationship). Returns the updated scheduled workout.")
    public ScheduleSummary markWorkoutCompleted(
            @ToolParam(description = "Scheduled workout ID (from getSchedule)") String scheduledWorkoutId) {
        scheduledWorkoutAccessService.requireAccessible(SecurityUtils.getCurrentUserId(), scheduledWorkoutId);
        ScheduledWorkout sw = scheduleService.markCompleted(scheduledWorkoutId);
        return ScheduleSummary.from(sw, resolveTitle(sw.getTrainingId()));
    }

    @Tool(description = "Save the athlete's feedback on one of their own scheduled workouts: how it felt "
            + "(feeling 1 = very bad ... 5 = very good), RPE (Rate of Perceived Exertion, 1-10) and/or a free "
            + "comment (max 2000 chars). At least one of the three is required; calling again replaces the "
            + "previous feedback. Only the athlete the workout belongs to can give feedback; their coach is "
            + "notified the first time. Returns the updated scheduled workout with its feedback.")
    public ScheduleSummary saveWorkoutFeedback(
            @ToolParam(description = "Scheduled workout ID (from getSchedule)") String scheduledWorkoutId,
            @ToolParam(required = false, description = "How the workout felt, 1 (very bad) to 5 (very good)") Integer feeling,
            @ToolParam(required = false, description = "RPE (Rate of Perceived Exertion), 1 (very easy) to 10 (maximal)") Integer rpe,
            @ToolParam(required = false, description = "Optional free comment for the coach (max 2000 chars)") String comment) {
        ScheduledWorkout sw = feedbackService.saveFeedback(SecurityUtils.getCurrentUserId(), scheduledWorkoutId,
                new WorkoutFeedbackService.FeedbackRequest(comment, feeling, rpe));
        return ScheduleSummary.from(sw, resolveTitle(sw.getTrainingId()));
    }

    @Tool(description = "Get full detail of a single scheduled workout: id, training id, resolved training title, scheduled date, status (PENDING, COMPLETED, SKIPPED or MISSED), notes and the athlete's feedback (feeling, RPE, comment).")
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

    public record ScheduleSummary(String id, String trainingId, String title, String date, String status, String notes,
                                  FeedbackSummary feedback) {
        public static ScheduleSummary from(ScheduledWorkout sw, String title) {
            return new ScheduleSummary(
                    sw.getId(), sw.getTrainingId(), title,
                    sw.getScheduledDate() != null ? sw.getScheduledDate().toString() : null,
                    sw.getStatus() != null ? sw.getStatus().name() : null,
                    sw.getNotes(),
                    FeedbackSummary.from(sw.getFeedback()));
        }
    }

    /** Athlete feedback on a scheduled workout (feeling 1-5, RPE 1-10, comment); null when none was given. */
    public record FeedbackSummary(Integer feeling, Integer rpe, String comment) {
        static FeedbackSummary from(WorkoutFeedback f) {
            return f == null ? null : new FeedbackSummary(f.feeling(), f.rpe(), f.comment());
        }
    }
}
