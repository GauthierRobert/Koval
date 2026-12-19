package com.koval.trainingplannerbackend.training.history;

import com.koval.trainingplannerbackend.coach.ScheduleStatus;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutEnrichmentService;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutResponse;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutService;
import com.koval.trainingplannerbackend.training.history.AnalyticsService.PmcDataPoint;
import com.koval.trainingplannerbackend.config.DateRangeGuard;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Performance Management Chart with forecast: the actual CTL/ATL/TSB from completed sessions,
 * optionally followed by predicted points projected from the athlete's pending scheduled workouts
 * (their TSS, or the training's estimated TSS). Shared by the REST API and the MCP tools, so both
 * see the same forecast.
 */
@Service
public class PmcService {

    /** Longest forecast served; plans rarely schedule further ahead. */
    public static final int MAX_FORECAST_DAYS = 180;
    /** Widest history range served, like the other analytics endpoints (about three years). */
    public static final int MAX_RANGE_DAYS = 1100;

    private final AnalyticsService analyticsService;
    private final ScheduledWorkoutService scheduledWorkoutService;
    private final ScheduledWorkoutEnrichmentService enrichmentService;

    public PmcService(AnalyticsService analyticsService, ScheduledWorkoutService scheduledWorkoutService,
                      ScheduledWorkoutEnrichmentService enrichmentService) {
        this.analyticsService = analyticsService;
        this.scheduledWorkoutService = scheduledWorkoutService;
        this.enrichmentService = enrichmentService;
    }

    /**
     * PMC points for [from, to] restricted to {@code sport}, plus {@code forecastDays} predicted
     * points after {@code to} (capped at {@value #MAX_FORECAST_DAYS}). Callers must have checked
     * access to {@code userId}'s data.
     */
    public List<PmcDataPoint> getPmc(String userId, LocalDate from, LocalDate to, PmcSport sport, int forecastDays) {
        DateRangeGuard.requireValidRange(from, to, MAX_RANGE_DAYS);
        int days = Math.clamp(forecastDays, 0, MAX_FORECAST_DAYS);
        Map<LocalDate, Map<String, Double>> planned = days > 0
                ? plannedDailyTss(userId, to.plusDays(1), to.plusDays(days), sport)
                : Map.of();
        return analyticsService.generatePmc(userId, from, to, sport, planned, days);
    }

    /**
     * Planned TSS per day and sport from the athlete's pending scheduled workouts in [start, end].
     * Workouts dated today or earlier are ignored: a still-pending past workout was missed.
     */
    Map<LocalDate, Map<String, Double>> plannedDailyTss(String userId, LocalDate start, LocalDate end,
                                                        PmcSport sport) {
        LocalDate firstFutureDay = LocalDate.now().plusDays(1);
        LocalDate effectiveStart = start.isBefore(firstFutureDay) ? firstFutureDay : start;
        if (effectiveStart.isAfter(end)) return Map.of();

        List<ScheduledWorkoutResponse> workouts = enrichmentService.enrichList(
                scheduledWorkoutService.getAthleteSchedule(userId, effectiveStart, end).stream()
                        .filter(w -> w.getStatus() == ScheduleStatus.PENDING)
                        .filter(w -> w.getScheduledDate() != null
                                && !w.getScheduledDate().isBefore(effectiveStart)
                                && !w.getScheduledDate().isAfter(end))
                        .toList());

        Map<LocalDate, Map<String, Double>> daily = new HashMap<>();
        for (ScheduledWorkoutResponse w : workouts) {
            if (w.tss() == null || w.tss() <= 0) continue;
            String sportType = w.sportType() != null ? w.sportType().name() : "CYCLING";
            if (!sport.includes(sportType)) continue;
            daily.computeIfAbsent(w.scheduledDate(), d -> new HashMap<>())
                    .merge(sportType, w.tss().doubleValue(), Double::sum);
        }
        return daily;
    }
}
