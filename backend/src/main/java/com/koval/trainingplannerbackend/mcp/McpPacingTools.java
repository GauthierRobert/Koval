package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.pacing.PacingDefaultsService;
import com.koval.trainingplannerbackend.pacing.PacingDiscipline;
import com.koval.trainingplannerbackend.pacing.PacingGenerationService;
import com.koval.trainingplannerbackend.pacing.PacingPlanService;
import com.koval.trainingplannerbackend.pacing.dto.PacingPlanResponse;
import com.koval.trainingplannerbackend.pacing.dto.PacingSummary;
import com.koval.trainingplannerbackend.pacing.dto.SavePacingPlanRequest;
import com.koval.trainingplannerbackend.pacing.dto.SavedPacingPlanDto;
import com.koval.trainingplannerbackend.race.Race;
import com.koval.trainingplannerbackend.race.RaceService;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * MCP tool adapter for race pacing plans: list/read the caller's saved plans and generate (and
 * save) a plan from the GPX courses attached to a catalog race. Only the per-leg summaries are
 * returned; the per-segment targets and route coordinates stay in the app.
 */
@Service
public class McpPacingTools {

    private static final int MAX_LABEL_LENGTH = 120;

    private final PacingPlanService pacingPlanService;
    private final PacingGenerationService generationService;
    private final RaceService raceService;
    private final PacingDefaultsService defaultsService;

    public McpPacingTools(PacingPlanService pacingPlanService, PacingGenerationService generationService,
                          RaceService raceService, PacingDefaultsService defaultsService) {
        this.defaultsService = defaultsService;
        this.pacingPlanService = pacingPlanService;
        this.generationService = generationService;
        this.raceService = raceService;
    }

    @Tool(description = "List your saved race pacing plans, newest first: id, label, linked race and goal ids, "
            + "discipline (SWIM, BIKE, RUN or TRIATHLON) and the summary of each leg (distance, estimated time, "
            + "target power or pace, calories and nutrition plan, and for the bike the average head (+) / tail (-) "
            + "wind in km/h when wind was modelled). Use getPacingPlan for one plan.")
    public List<PacingPlanSummary> listPacingPlans() {
        return pacingPlanService.list(SecurityUtils.getCurrentUserId()).stream()
                .map(PacingPlanSummary::from)
                .toList();
    }

    @Tool(description = "Get one of your saved race pacing plans by id: discipline, the athlete inputs used "
            + "(FTP, weight, threshold pace, CSS) and the summary of each leg (distance in m, estimated time in "
            + "seconds, average/normalized power or pace, calories, nutrition plan) plus the number of course "
            + "segments. Per-segment targets are shown in the app's pacing page.")
    public PacingPlanSummary getPacingPlan(
            @ToolParam(description = "Pacing plan ID (from listPacingPlans)") String planId) {
        return PacingPlanSummary.from(pacingPlanService.get(SecurityUtils.getCurrentUserId(), planId));
    }

    @Tool(description = "Generate a pacing plan for a catalog race from the GPX courses attached to it, with "
            + "your current FTP, weight, threshold pace and CSS (Critical Swim Speed), and save it to your pacing "
            + "plans. BIKE needs the race's bike GPX, RUN its run GPX and TRIATHLON both; SWIM needs no course. "
            + "The bike leg uses the race-day forecast wind (speed and direction, resolved into a head or tail "
            + "wind per course section) when the race is dated within the 16-day forecast horizon. "
            + "Fails when a needed course or threshold is missing. Find race IDs with searchRaces. "
            + "Returns the saved plan summary (per-leg distance, estimated time, target power/pace, nutrition, "
            + "average bike head/tail wind).")
    public Object generatePacingPlanForRace(
            @ToolParam(description = "Race catalog ID") String raceId,
            @ToolParam(description = "Discipline: SWIM, BIKE, RUN or TRIATHLON") String discipline,
            @ToolParam(required = false, description = "Optional goal ID to link the plan to") String goalId,
            @ToolParam(required = false, description = "Optional label (max 120 chars). Default: race title and discipline.") String label,
            @ToolParam(required = false, description = "Times the bike GPX is ridden (1-100, default 1)") Integer bikeLoops,
            @ToolParam(required = false, description = "Times the run GPX is run (1-100, default 1)") Integer runLoops) {
        if (raceId == null || raceId.isBlank()) return "Error: raceId is required.";
        PacingDiscipline disc = PacingDiscipline.parse(discipline);
        Race race = raceService.getRaceById(raceId);
        boolean needsBike = disc == PacingDiscipline.BIKE || disc == PacingDiscipline.TRIATHLON;
        boolean needsRun = disc == PacingDiscipline.RUN || disc == PacingDiscipline.TRIATHLON;
        if (needsBike && !race.bikeGpxPresent()) return "Error: this race has no bike GPX course.";
        if (needsRun && !race.runGpxPresent()) return "Error: this race has no run GPX course.";
        int bike = clampLoops(bikeLoops);
        int run = clampLoops(runLoops);

        String userId = SecurityUtils.getCurrentUserId();
        PacingPlanResponse plan = generationService.generateFromRace(userId, raceId, disc,
                needsBike ? defaultsService.raceDayWindProfile(raceId) : null, bike, run);
        String effectiveLabel = label != null && !label.isBlank() ? label.strip()
                : (race.getTitle() != null ? race.getTitle() : "Race") + " - " + disc.name();
        if (effectiveLabel.length() > MAX_LABEL_LENGTH) effectiveLabel = effectiveLabel.substring(0, MAX_LABEL_LENGTH);
        SavedPacingPlanDto saved = pacingPlanService.save(userId, new SavePacingPlanRequest(
                effectiveLabel, raceId, goalId, disc.name(), null, bike, run, plan));
        return PacingPlanSummary.from(saved);
    }

    private static int clampLoops(Integer loops) {
        return loops == null ? 1 : Math.clamp(loops, 1, 100);
    }

    public record PacingPlanSummary(String id, String label, String raceId, String goalId, String discipline,
                                    String createdAt, PacingLegSummary bike, PacingLegSummary run,
                                    PacingLegSummary swim, Integer bikeSegments, Integer runSegments) {
        static PacingPlanSummary from(SavedPacingPlanDto p) {
            PacingPlanResponse plan = p.plan();
            return new PacingPlanSummary(p.id(), p.label(), p.raceId(), p.goalId(), p.discipline(),
                    p.createdAt() != null ? p.createdAt().toString() : null,
                    plan != null ? PacingLegSummary.from(plan.bikeSummary()) : null,
                    plan != null ? PacingLegSummary.from(plan.runSummary()) : null,
                    plan != null ? PacingLegSummary.from(plan.swimSummary()) : null,
                    plan != null && plan.bikeSegments() != null ? plan.bikeSegments().size() : null,
                    plan != null && plan.runSegments() != null ? plan.runSegments().size() : null);
        }
    }

    /**
     * One leg: distance (m), estimated time (s), targets and fuelling. {@code averageHeadwindKmh}: bike only,
     * mean head (+) / tail (-) wind over the leg in km/h, null when the plan was made without wind.
     */
    public record PacingLegSummary(double distanceMeters, long estimatedSeconds, Integer averagePower,
                                   Integer normalizedPower, String averagePace, int calories,
                                   String nutritionPlan, String targetBasis, Double averageHeadwindKmh) {
        static PacingLegSummary from(PacingSummary s) {
            if (s == null) return null;
            return new PacingLegSummary(s.totalDistance(), Math.round(s.estimatedTotalTime()), s.averagePower(),
                    s.normalizedPower(), s.averagePace(), s.totalCalories(), s.nutritionPlan(), s.targetBasis(),
                    s.averageHeadwindKmh());
        }
    }
}
