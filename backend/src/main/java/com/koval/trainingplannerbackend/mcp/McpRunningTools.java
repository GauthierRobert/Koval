package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.training.running.RunningAnalyticsService;
import com.koval.trainingplannerbackend.training.running.dto.AerobicTrendResponse;
import com.koval.trainingplannerbackend.training.running.dto.PaceProfileResponse;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Service;

import java.time.LocalDate;

/**
 * MCP tool adapter for running analytics across many runs. Delegates to
 * {@link RunningAnalyticsService}; read-only.
 */
@Service
public class McpRunningTools {

    private final RunningAnalyticsService runningAnalyticsService;
    private final McpAccessResolver accessResolver;

    public McpRunningTools(RunningAnalyticsService runningAnalyticsService, McpAccessResolver accessResolver) {
        this.runningAnalyticsService = runningAnalyticsService;
        this.accessResolver = accessResolver;
    }

    @Tool(description = "Get a runner's pace profile for a date range, computed from the runs' FIT files. Returns: "
            + "'period' and 'allTime' best efforts per duration (30 s to 3 h; each with speedMps, paceSecondsPerKm, "
            + "distanceMeters and the run it came from); 'criticalSpeed' (CS, the pace that can be held for a long "
            + "time, close to threshold pace, and D' in meters, the distance that can be run above it), fitted on the "
            + "period's 3 to 20 min efforts and null when those efforts are not hard enough; 'predictions' for 5K, 10K, "
            + "half marathon and marathon (Riegel formula from the closest effort, with a HIGH/MEDIUM/LOW confidence); "
            + "the saved threshold pace and, when critical speed is at least 2 % faster, a suggested one. Paces are "
            + "seconds per km. Use for 'what could I run a 10K in', 'what is my threshold pace', running fitness peaks. "
            + "Omit athleteId for your own runs; pass a coached athlete's id to read theirs (requires COACH role and "
            + "a coaching relationship).")
    public PaceProfileResponse getRunningPaceProfile(
            @ToolParam(description = "Start date inclusive (YYYY-MM-DD). 6 to 12 weeks back is typical.") LocalDate from,
            @ToolParam(description = "End date inclusive (YYYY-MM-DD), usually today") LocalDate to,
            @ToolParam(required = false, description = "Coached athlete's user ID. Omit/null for your own runs.") String athleteId) {
        String userId = accessResolver.resolve(athleteId).subjectId();
        return runningAnalyticsService.paceProfile(userId, from, to);
    }

    @Tool(description = "Get the aerobic efficiency trend of a runner's easy runs over a date range: is easy running "
            + "getting cheaper? Efficiency factor = meters per minute per heartbeat over the steady part of a run "
            + "(higher = fitter). Only steady, easy, flat runs of 20 min or more count (included=true); others carry "
            + "an 'exclusion' reason: NO_DATA (no FIT file), NO_HEART_RATE, TOO_SHORT, TOO_HARD (average heart rate "
            + "above 85 % of the highest heart rate seen), UNSTEADY (intervals), HILLY (over 15 m climb per km). "
            + "Returns every run, weekly medians, the trend (changePct between the fitted start and end efficiency; "
            + "null with fewer than 4 counted runs over 2 weeks) and the typical aerobic decoupling (% of efficiency "
            + "lost in the second half; under 5 % is good aerobic durability). Use 8 to 24 weeks for a meaningful "
            + "trend. Omit athleteId for your own runs; pass a coached athlete's id to read theirs (requires COACH "
            + "role and a coaching relationship).")
    public AerobicTrendResponse getRunningAerobicTrend(
            @ToolParam(description = "Start date inclusive (YYYY-MM-DD)") LocalDate from,
            @ToolParam(description = "End date inclusive (YYYY-MM-DD), usually today") LocalDate to,
            @ToolParam(required = false, description = "Coached athlete's user ID. Omit/null for your own runs.") String athleteId) {
        String userId = accessResolver.resolve(athleteId).subjectId();
        return runningAnalyticsService.aerobicTrend(userId, from, to);
    }
}
