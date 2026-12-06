package com.koval.trainingplannerbackend.plan;

import com.koval.trainingplannerbackend.coach.ScheduleStatus;
import com.koval.trainingplannerbackend.coach.ScheduledWorkout;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutRepository;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class PlanAnalyticsServiceTest {

    @Mock private TrainingPlanRepository planRepository;
    @Mock private ScheduledWorkoutRepository scheduledWorkoutRepository;

    private PlanAnalyticsService service;
    private TrainingPlan plan;

    @BeforeEach
    void setUp() {
        service = new PlanAnalyticsService(planRepository, scheduledWorkoutRepository);
        plan = new TrainingPlan();
        plan.setId("plan-1");
        plan.setCreatedBy("coach-1");
        plan.setStartDate(LocalDate.now().minusWeeks(1));
        plan.setDurationWeeks(1);
        plan.setAthleteIds(new ArrayList<>(List.of("ath-a", "ath-b")));
        PlanWeek week = new PlanWeek();
        week.setWeekNumber(1);
        week.setTargetTss(100);
        PlanDay day = new PlanDay();
        day.setDayOfWeek(DayOfWeek.MONDAY);
        day.getScheduledWorkoutIds().addAll(List.of("a1", "a2", "b1"));
        week.getDays().add(day);
        plan.getWeeks().add(week);
        when(planRepository.findById("plan-1")).thenReturn(Optional.of(plan));
    }

    private static ScheduledWorkout sw(String id, String athleteId, ScheduleStatus status, Integer tss) {
        ScheduledWorkout sw = new ScheduledWorkout();
        sw.setId(id);
        sw.setPlanId("plan-1");
        sw.setAthleteId(athleteId);
        sw.setStatus(status);
        sw.setTss(tss);
        return sw;
    }

    @Test
    void getAnalytics_givenAthlete_countsOnlyThatAthletesWorkouts() {
        when(scheduledWorkoutRepository.findByPlanIdAndAthleteId("plan-1", "ath-a")).thenReturn(List.of(
                sw("a1", "ath-a", ScheduleStatus.COMPLETED, 80),
                sw("a2", "ath-a", ScheduleStatus.COMPLETED, 70)));

        PlanAnalytics analytics = service.getAnalytics("plan-1", "ath-a");

        assertEquals("ath-a", analytics.athleteId());
        assertEquals(100, analytics.totalTargetTss());
        assertEquals(150, analytics.totalActualTss());
        // Display value capped, raw value exposes the overreach.
        assertEquals(100.0, analytics.overallAdherencePercent());
        assertEquals(150.0, analytics.overallAdherenceRawPercent());
        assertEquals(150.0, analytics.weeklyBreakdown().getFirst().adherenceRawPercent());
        verify(scheduledWorkoutRepository, never()).findByPlanId(any());
    }

    @Test
    void getAnalytics_givenNoAthlete_scalesTargetByAthleteCount() {
        when(scheduledWorkoutRepository.findByPlanId("plan-1")).thenReturn(List.of(
                sw("a1", "ath-a", ScheduleStatus.COMPLETED, 100),
                sw("b1", "ath-b", ScheduleStatus.MISSED, 90)));

        PlanAnalytics analytics = service.getAnalytics("plan-1");

        assertNull(analytics.athleteId());
        assertEquals(200, analytics.totalTargetTss());
        assertEquals(100, analytics.totalActualTss());
        assertEquals(50.0, analytics.overallAdherencePercent());
    }

    @Test
    void getProgress_countsMissedSeparately() {
        when(scheduledWorkoutRepository.findByPlanIdAndAthleteId("plan-1", "ath-b")).thenReturn(List.of(
                sw("b1", "ath-b", ScheduleStatus.MISSED, null),
                sw("b2", "ath-b", ScheduleStatus.COMPLETED, null),
                sw("b3", "ath-b", ScheduleStatus.PENDING, null),
                sw("b4", "ath-b", ScheduleStatus.SKIPPED, null)));

        PlanProgress progress = service.getProgress("plan-1", "ath-b");

        assertEquals(4, progress.totalWorkouts());
        assertEquals(1, progress.missedWorkouts());
        assertEquals(1, progress.completedWorkouts());
        assertEquals(25, progress.completionPercent());
    }

    @Test
    void resolveScope_givenAssignedAthlete_alwaysScopesToThemselves() {
        assertEquals("ath-a", service.resolveScope("plan-1", "ath-a", "ath-b"));
    }

    @Test
    void resolveScope_givenOwner_usesRequestedAthleteOrAggregate() {
        assertEquals("ath-b", service.resolveScope("plan-1", "coach-1", "ath-b"));
        assertNull(service.resolveScope("plan-1", "coach-1", null));
    }

    @Test
    void resolveScope_givenOwnerAndForeignAthlete_isRejected() {
        assertThrows(ValidationException.class, () -> service.resolveScope("plan-1", "coach-1", "stranger"));
    }

    @Test
    void resolveScope_givenSelfPlanWithoutAthletes_scopesToOwner() {
        plan.setAthleteIds(new ArrayList<>());
        assertEquals("coach-1", service.resolveScope("plan-1", "coach-1", null));
    }

    @Test
    void listPlansByAthleteWithProgress_queriesTheAthletesWorkoutsOnly() {
        when(planRepository.findByAthleteIdsContaining("ath-a")).thenReturn(List.of(plan));
        when(scheduledWorkoutRepository.findByPlanIdInAndAthleteId(List.of("plan-1"), "ath-a"))
                .thenReturn(List.of(sw("a1", "ath-a", ScheduleStatus.COMPLETED, 50)));

        List<AthletePlanSummary> summaries = service.listPlansByAthleteWithProgress("ath-a");

        assertEquals(1, summaries.getFirst().progress().totalWorkouts());
        assertEquals(50, summaries.getFirst().analytics().totalActualTss());
        verify(scheduledWorkoutRepository, never()).findByPlanIdIn(any());
    }
}
