package com.koval.trainingplannerbackend.training.history;

import com.koval.trainingplannerbackend.coach.ScheduleStatus;
import com.koval.trainingplannerbackend.coach.ScheduledWorkout;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutEnrichmentService;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutResponse;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutService;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.training.model.SportType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class PmcServiceTest {

    @Mock private AnalyticsService analyticsService;
    @Mock private ScheduledWorkoutService scheduledWorkoutService;
    @Mock private ScheduledWorkoutEnrichmentService enrichmentService;

    private PmcService service;
    private final LocalDate today = LocalDate.now();

    @BeforeEach
    void setUp() {
        service = new PmcService(analyticsService, scheduledWorkoutService, enrichmentService);
    }

    private static ScheduledWorkout workout(LocalDate date, ScheduleStatus status) {
        ScheduledWorkout w = new ScheduledWorkout();
        w.setScheduledDate(date);
        w.setStatus(status);
        return w;
    }

    private static ScheduledWorkoutResponse response(LocalDate date, SportType sport, Integer tss) {
        return new ScheduledWorkoutResponse(null, null, "u1", null, date, ScheduleStatus.PENDING, null, tss,
                null, null, null, null, null, null, sport, null, false, null, null, null, null, null, null, null, null);
    }

    @Test
    void forecast_sumsPendingWorkoutsPerDayAndSport() {
        LocalDate d1 = today.plusDays(1);
        LocalDate d2 = today.plusDays(2);
        List<ScheduledWorkout> raw = List.of(workout(d1, ScheduleStatus.PENDING), workout(d1, ScheduleStatus.PENDING),
                workout(d2, ScheduleStatus.COMPLETED), workout(d2, ScheduleStatus.PENDING));
        when(scheduledWorkoutService.getAthleteSchedule(eq("u1"), any(), any())).thenReturn(raw);
        when(enrichmentService.enrichList(anyList())).thenAnswer(inv -> {
            List<ScheduledWorkout> pending = inv.getArgument(0);
            assertEquals(3, pending.size(), "Only pending workouts are projected");
            return List.of(response(d1, SportType.CYCLING, 60), response(d1, SportType.SWIMMING, 40),
                    response(d2, SportType.RUNNING, 50));
        });

        Map<LocalDate, Map<String, Double>> planned = service.plannedDailyTss("u1", d1, today.plusDays(5), PmcSport.ALL);

        assertEquals(Map.of("CYCLING", 60.0, "SWIMMING", 40.0), planned.get(d1));
        assertEquals(Map.of("RUNNING", 50.0), planned.get(d2));
    }

    @Test
    void forecast_appliesTheSportFilter() {
        LocalDate d1 = today.plusDays(1);
        when(scheduledWorkoutService.getAthleteSchedule(eq("u1"), any(), any()))
                .thenReturn(List.of(workout(d1, ScheduleStatus.PENDING)));
        when(enrichmentService.enrichList(anyList())).thenReturn(List.of(
                response(d1, SportType.CYCLING, 60), response(d1, SportType.RUNNING, 30)));

        Map<LocalDate, Map<String, Double>> planned = service.plannedDailyTss("u1", d1, d1, PmcSport.RUNNING);

        assertEquals(Map.of("RUNNING", 30.0), planned.get(d1));
    }

    @Test
    void getPmc_withoutForecast_skipsTheSchedule() {
        service.getPmc("u1", today.minusDays(7), today, PmcSport.ALL, 0);

        verify(analyticsService).generatePmc("u1", today.minusDays(7), today, PmcSport.ALL, Map.of(), 0);
        verifyNoInteractions(scheduledWorkoutService, enrichmentService);
    }

    @Test
    void getPmc_capsTheForecast() {
        when(scheduledWorkoutService.getAthleteSchedule(eq("u1"), any(), any())).thenReturn(List.of());
        when(enrichmentService.enrichList(anyList())).thenReturn(List.of());

        service.getPmc("u1", today.minusDays(7), today, PmcSport.ALL, 10_000);

        verify(analyticsService).generatePmc(eq("u1"), any(), any(), eq(PmcSport.ALL), anyMap(),
                eq(PmcService.MAX_FORECAST_DAYS));
    }

    @Test
    void getPmc_rejectsARangeWiderThanTheLimit() {
        LocalDate from = today.minusDays(PmcService.MAX_RANGE_DAYS);

        assertThrows(ValidationException.class, () -> service.getPmc("u1", from, today, PmcSport.ALL, 0));
        verifyNoInteractions(analyticsService);
    }

    @Test
    void getPmc_rejectsAnEndBeforeTheStart() {
        assertThrows(ValidationException.class,
                () -> service.getPmc("u1", today, today.minusDays(1), PmcSport.ALL, 0));
    }
}
