package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.wellness.WellnessService;
import com.koval.trainingplannerbackend.wellness.dto.WellnessAverages;
import com.koval.trainingplannerbackend.wellness.dto.WellnessEntryRequest;
import com.koval.trainingplannerbackend.wellness.dto.WellnessEntryResponse;
import com.koval.trainingplannerbackend.wellness.dto.WellnessTrendResponse;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * MCP tool adapter for the daily wellness log (HRV, resting HR, sleep, subjective scores) and its
 * readiness trend. Delegates to {@link WellnessService}; coaches read athletes through the same
 * {@link com.koval.trainingplannerbackend.coach.AthleteAccessService} rule as REST.
 */
@Service
public class McpWellnessTools {

    private final WellnessService wellnessService;
    private final Validator validator;

    public McpWellnessTools(WellnessService wellnessService, Validator validator) {
        this.wellnessService = wellnessService;
        this.validator = validator;
    }

    @Tool(description = "Log your own wellness values for one day: HRV (RMSSD, ms), resting heart rate (bpm), "
            + "sleep hours and sleep quality, and subjective 1-5 scores for fatigue, soreness, stress and mood "
            + "(1 = low, 5 = high), plus notes. Values given replace that day's values; values omitted are kept "
            + "from any entry already logged for the day. At least one value is required; days more than one "
            + "day ahead are refused. Returns the saved entry.")
    public WellnessEntryResponse logWellness(
            @ToolParam(required = false, description = "Day of the entry (YYYY-MM-DD). Default: today.") LocalDate date,
            @ToolParam(required = false, description = "Heart-rate variability, RMSSD in ms (1-300)") Double hrvRmssd,
            @ToolParam(required = false, description = "Morning resting heart rate in bpm (25-130)") Integer restingHr,
            @ToolParam(required = false, description = "Hours slept (0-24, e.g. 7.5)") Double sleepHours,
            @ToolParam(required = false, description = "Sleep quality, 1 (very poor) to 5 (excellent)") Integer sleepQuality,
            @ToolParam(required = false, description = "Fatigue, 1 (fresh) to 5 (exhausted)") Integer fatigue,
            @ToolParam(required = false, description = "Muscle soreness, 1 (none) to 5 (very sore)") Integer soreness,
            @ToolParam(required = false, description = "Stress, 1 (relaxed) to 5 (very stressed)") Integer stress,
            @ToolParam(required = false, description = "Mood, 1 (very low) to 5 (great)") Integer mood,
            @ToolParam(required = false, description = "Optional free notes (max 1000 chars)") String notes) {
        if (hrvRmssd == null && restingHr == null && sleepHours == null && sleepQuality == null
                && fatigue == null && soreness == null && stress == null && mood == null
                && (notes == null || notes.isBlank())) {
            throw new ValidationException("Provide at least one wellness value", "WELLNESS_EMPTY");
        }
        String userId = SecurityUtils.getCurrentUserId();
        LocalDate day = date != null ? date : LocalDate.now();
        WellnessEntryResponse existing = wellnessService.listEntries(userId, null, day, day).stream()
                .filter(e -> day.equals(e.date()))
                .findFirst().orElse(null);
        WellnessEntryRequest request = new WellnessEntryRequest(
                pick(hrvRmssd, existing, WellnessEntryResponse::hrvRmssd),
                pick(restingHr, existing, WellnessEntryResponse::restingHr),
                pick(sleepHours, existing, WellnessEntryResponse::sleepHours),
                pick(sleepQuality, existing, WellnessEntryResponse::sleepQuality),
                pick(fatigue, existing, WellnessEntryResponse::fatigue),
                pick(soreness, existing, WellnessEntryResponse::soreness),
                pick(stress, existing, WellnessEntryResponse::stress),
                pick(mood, existing, WellnessEntryResponse::mood),
                pick(notes, existing, WellnessEntryResponse::notes));
        Set<ConstraintViolation<WellnessEntryRequest>> violations = validator.validate(request);
        if (!violations.isEmpty()) {
            throw new ValidationException(violations.stream()
                    .map(v -> v.getPropertyPath() + " " + v.getMessage())
                    .sorted()
                    .collect(Collectors.joining("; ")), "WELLNESS_INVALID");
        }
        return wellnessService.upsertEntry(userId, day, request);
    }

    @Tool(description = "Get the wellness readiness trend as of a day: the latest entry of the last 28 days, "
            + "7-day and 28-day averages of every wellness value, the HRV and resting heart rate baselines (mean "
            + "of the 7 days before the latest entry) with the latest deviation from them, and a readiness signal "
            + "(GOOD, CAUTION or LOW; null when there is not enough data). Omit athleteId for your own trend; "
            + "pass a coached athlete's id to read theirs (requires COACH role and a coaching relationship).")
    public WellnessTrendSummary getWellnessTrend(
            @ToolParam(required = false, description = "Day the trend is computed for (YYYY-MM-DD). Default: today.") LocalDate asOf,
            @ToolParam(required = false, description = "Coached athlete's user ID. Omit/null for your own trend.") String athleteId) {
        WellnessTrendResponse trend = wellnessService.getTrend(SecurityUtils.getCurrentUserId(), athleteId, asOf);
        return WellnessTrendSummary.from(trend);
    }

    /** The trend without the 28 raw entries (the latest one and the averages carry the signal). */
    public record WellnessTrendSummary(String asOf, WellnessEntryResponse latest,
                                       WellnessAverages last7, WellnessAverages last28,
                                       Double hrvBaseline, Double hrvDeviationPct,
                                       Double restingHrBaseline, Double restingHrDeviation,
                                       String signal, int loggedDays) {
        static WellnessTrendSummary from(WellnessTrendResponse t) {
            List<WellnessEntryResponse> entries = t.entries() != null ? t.entries() : List.of();
            return new WellnessTrendSummary(
                    t.asOf() != null ? t.asOf().toString() : null, t.latest(), t.last7(), t.last28(),
                    t.hrvBaseline(), t.hrvDeviationPct(), t.restingHrBaseline(), t.restingHrDeviation(),
                    t.signal(), entries.size());
        }
    }

    private static <T> T pick(T given, WellnessEntryResponse existing,
                              java.util.function.Function<WellnessEntryResponse, T> current) {
        if (given != null) return given;
        return existing != null ? current.apply(existing) : null;
    }
}
