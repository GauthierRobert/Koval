package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.plan.notation.PlanNotationService;
import com.koval.trainingplannerbackend.training.notation.NotationGrammar;
import com.koval.trainingplannerbackend.training.notation.TrainingNotationService;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * MCP tools that create many workouts, or a whole multi-week plan, from compact text notation
 * (same grammar as the app's "Import workouts" and "Plan from text" dialogs).
 */
@Service
public class McpNotationTools {

    private static final int MAX_TEXT = 100_000;

    private final TrainingNotationService trainingNotationService;
    private final PlanNotationService planNotationService;

    public McpNotationTools(TrainingNotationService trainingNotationService, PlanNotationService planNotationService) {
        this.trainingNotationService = trainingNotationService;
        this.planNotationService = planNotationService;
    }

    @Tool(description = """
            Check a batch-workout text or a plan text WITHOUT creating anything. Returns what would be \
            created (titles, sport, duration in seconds, estimated TSS = Training Stress Score) and a list \
            of errors with their 1-based line number; 'valid' is true when the text can be imported as is. \
            Call it before importTrainingsFromNotation / createPlanFromNotation and fix every error. \
            """ + NotationGrammar.WORKOUT + " " + NotationGrammar.BATCH + " " + NotationGrammar.PLAN)
    public Object previewNotation(
            @ToolParam(description = "What the text is: 'BATCH' (one workout per line) or 'PLAN' (multi-week plan)") String kind,
            @ToolParam(description = "The batch or plan text, lines separated by \\n") String text) {
        String error = checkText(text);
        if (error != null) return error;
        String userId = SecurityUtils.getCurrentUserId();
        String k = kind == null ? "" : kind.trim().toUpperCase();
        return switch (k) {
            case "BATCH" -> trainingNotationService.previewBatch(text, userId);
            case "PLAN" -> planNotationService.preview(text, userId);
            default -> "Error: kind must be 'BATCH' or 'PLAN'.";
        };
    }

    @Tool(description = """
            Create several structured workouts at once in the user's training library from a batch text \
            (one workout per line). All-or-nothing: if any line is invalid nothing is created and the \
            line errors are returned — use previewNotation first. Returns the created trainings (id, \
            title, sport, duration in seconds, estimated TSS); they appear in the user's workout list. \
            """ + NotationGrammar.BATCH + " " + NotationGrammar.WORKOUT)
    public Object importTrainingsFromNotation(
            @ToolParam(description = "Batch text: one workout per line 'SPORT | Title | TYPE | notation'") String text,
            @ToolParam(required = false, description = "Coach only: coach group IDs to share the new workouts with (optional)") List<String> groupIds) {
        String error = checkText(text);
        if (error != null) return error;
        try {
            return trainingNotationService.importBatch(text, groupIds, SecurityUtils.getCurrentUserId());
        } catch (ValidationException e) {
            return "Error: nothing was created. " + e.getMessage();
        }
    }

    @Tool(description = """
            Create a complete multi-week training plan from a plan text in ONE call: creates every \
            workout the text defines in the user's library (each alias or identical inline workout once) \
            and a DRAFT plan with those workouts on their days. All-or-nothing: if any line is invalid \
            nothing is created and the line errors are returned — use previewNotation first. To put the \
            plan on the calendar afterwards, call setPlanStatus(planId, 'ACTIVE', startDate). Returns the \
            plan id, title, sport, number of weeks, number of planned workouts and the created trainings. \
            """ + NotationGrammar.PLAN + " " + NotationGrammar.WORKOUT)
    public Object createPlanFromNotation(
            @ToolParam(description = "Plan text: PLAN header, @alias workouts, weeks (W1…) and day lines (MON …)") String text,
            @ToolParam(required = false, description = "Coach only: coach group IDs to share the new workouts with (optional)") List<String> groupIds) {
        String error = checkText(text);
        if (error != null) return error;
        try {
            return planNotationService.create(text, groupIds, SecurityUtils.getCurrentUserId());
        } catch (ValidationException e) {
            return "Error: nothing was created. " + e.getMessage();
        }
    }

    private static String checkText(String text) {
        if (text == null || text.isBlank()) return "Error: text is required.";
        if (text.length() > MAX_TEXT) return "Error: text is longer than " + MAX_TEXT + " characters.";
        return null;
    }
}
