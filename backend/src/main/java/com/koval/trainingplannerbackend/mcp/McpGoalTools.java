package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.goal.RaceGoal;
import com.koval.trainingplannerbackend.goal.RaceGoalResponse;
import com.koval.trainingplannerbackend.goal.RaceGoalService;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.List;

/**
 * MCP tool adapter for race goal operations.
 */
@Service
public class McpGoalTools {

    private final RaceGoalService raceGoalService;
    private final McpAccessResolver accessResolver;

    public McpGoalTools(RaceGoalService raceGoalService, McpAccessResolver accessResolver) {
        this.raceGoalService = raceGoalService;
        this.accessResolver = accessResolver;
    }

    @Tool(description = "List race goals, sorted by race date (goals without a linked race last). Each goal has "
            + "id, title, sport, race date, priority (A = main target, B = important, C = training race), "
            + "distance, location, target time and daysUntil (-1 when there is no date). Omit athleteId for "
            + "your own goals; pass a coached athlete's id to read theirs (requires COACH role and a coaching "
            + "relationship).")
    public List<GoalSummary> listGoals(
            @ToolParam(required = false, description = "Coached athlete's user ID. Omit/null for your own goals.") String athleteId) {
        String subjectId = accessResolver.resolve(athleteId).subjectId();
        return raceGoalService.getGoalsForAthlete(subjectId).stream().map(GoalSummary::from).toList();
    }

    @Tool(description = "Get a single race goal by id, including the linked race details if any.")
    public GoalSummary getGoal(
            @ToolParam(description = "Goal ID") String goalId) {
        String userId = SecurityUtils.getCurrentUserId();
        return GoalSummary.from(raceGoalService.getGoal(goalId, userId));
    }

    @Tool(description = "Create a new race goal. Priority is A (main target), B (important), or C (training race). The goal date comes from the linked race catalog entry when a raceId is given, otherwise from targetDate (for a goal that is not a catalog race, e.g. a time trial or a personal challenge).")
    public GoalSummary createGoal(
            @ToolParam(description = "Goal title (e.g. 'Sub-3 hour marathon')") String title,
            @ToolParam(description = "Sport: CYCLING, RUNNING, SWIMMING, TRIATHLON, or OTHER") String sport,
            @ToolParam(description = "Priority: A, B, or C") String priority,
            @ToolParam(required = false, description = "Optional race catalog ID to link (provides the date)") String raceId,
            @ToolParam(required = false, description = "Optional notes") String notes,
            @ToolParam(required = false, description = "Optional goal date (YYYY-MM-DD), used when no race is linked") LocalDate targetDate) {
        String userId = SecurityUtils.getCurrentUserId();
        RaceGoal goal = new RaceGoal();
        goal.setTargetDate(targetDate);
        goal.setTitle(title);
        goal.setSport(sport);
        goal.setPriority(priority);
        goal.setRaceId(raceId);
        goal.setNotes(notes);
        RaceGoal saved = raceGoalService.createGoal(userId, goal);
        return GoalSummary.from(RaceGoalResponse.from(saved, null));
    }

    @Tool(description = "Update an existing race goal. Pass null for any field you don't want to change. Cannot reassign athleteId. The date of a goal linked to a race comes from the race; for a goal without a race, set targetDate.")
    public GoalSummary updateGoal(
            @ToolParam(description = "Goal ID to update") String goalId,
            @ToolParam(required = false, description = "New title (null = unchanged)") String title,
            @ToolParam(required = false, description = "New sport (null = unchanged)") String sport,
            @ToolParam(required = false, description = "New priority A/B/C (null = unchanged)") String priority,
            @ToolParam(required = false, description = "New target time (null = unchanged)") String targetTime,
            @ToolParam(required = false, description = "New notes (null = unchanged)") String notes,
            @ToolParam(required = false, description = "New goal date (YYYY-MM-DD), used when no race is linked (null = unchanged)") LocalDate targetDate) {
        String userId = SecurityUtils.getCurrentUserId();
        RaceGoalResponse current = raceGoalService.getGoal(goalId, userId);
        RaceGoal update = new RaceGoal();
        update.setTitle(title != null ? title : current.title());
        update.setSport(sport != null ? sport : current.sport());
        update.setPriority(priority != null ? priority : current.priority());
        update.setTargetTime(targetTime != null ? targetTime : current.targetTime());
        update.setNotes(notes != null ? notes : current.notes());
        update.setDistance(current.distance());
        update.setLocation(current.location());
        update.setRaceId(current.raceId());
        update.setTargetDate(targetDate != null ? targetDate : current.targetDate());
        RaceGoal saved = raceGoalService.updateGoal(goalId, userId, update);
        return GoalSummary.from(RaceGoalResponse.from(saved, current.race()));
    }

    @Tool(description = "Permanently delete one of your race goals by ID (the race itself stays in the catalog). "
            + "This cannot be undone. Returns a confirmation message.")
    public String deleteGoal(
            @ToolParam(description = "Goal ID to delete (from listGoals)") String goalId) {
        String userId = SecurityUtils.getCurrentUserId();
        raceGoalService.deleteGoal(goalId, userId);
        return "Goal deleted.";
    }

    public record GoalSummary(String id, String title, String sport, String raceDate,
                               String priority, String distance, String location,
                               String targetTime, long daysUntil) {
        static GoalSummary from(RaceGoalResponse g) {
            String raceDate = g.raceDate();
            long days = -1;
            if (raceDate != null) {
                try {
                    // Total days, not Period.getDays() (which drops whole months).
                    days = ChronoUnit.DAYS.between(LocalDate.now(), LocalDate.parse(raceDate));
                } catch (DateTimeParseException ignored) {}
            }
            return new GoalSummary(
                    g.id(), g.title(), g.sport(),
                    raceDate,
                    g.priority(), g.distance(), g.location(), g.targetTime(), days);
        }
    }
}
