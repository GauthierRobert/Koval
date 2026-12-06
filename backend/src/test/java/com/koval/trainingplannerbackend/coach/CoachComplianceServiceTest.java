package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.training.model.CyclingTraining;
import com.koval.trainingplannerbackend.training.model.Training;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class CoachComplianceServiceTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 12, 3); // Thursday

    private static ScheduledWorkout sw(LocalDate date, ScheduleStatus status, Integer tss) {
        ScheduledWorkout sw = new ScheduledWorkout();
        sw.setAthleteId("ath-1");
        sw.setTrainingId("t-1");
        sw.setScheduledDate(date);
        sw.setStatus(status);
        sw.setTss(tss);
        return sw;
    }

    private static Map<String, Training> trainings() {
        Training t = new CyclingTraining();
        t.setId("t-1");
        t.setEstimatedDurationSeconds(3600);
        t.setEstimatedTss(60);
        return Map.of("t-1", t);
    }

    @Test
    void compute_givenMixedWeek_countsStatusesAndExcludesFuturePendingFromCompliance() {
        List<ScheduledWorkout> week = List.of(
                sw(TODAY.minusDays(3), ScheduleStatus.COMPLETED, 75),
                sw(TODAY.minusDays(2), ScheduleStatus.MISSED, null),
                sw(TODAY.minusDays(1), ScheduleStatus.SKIPPED, null),
                sw(TODAY.minusDays(1), ScheduleStatus.COMPLETED, null),
                sw(TODAY.plusDays(2), ScheduleStatus.PENDING, null));

        CoachComplianceService.AthleteCompliance c = CoachComplianceService.compute(
                "ath-1", "Ann", null, week, trainings(), TODAY);

        assertEquals(5, c.planned());
        assertEquals(5 * 3600, c.plannedDurationSeconds());
        assertEquals(300, c.plannedTss());
        assertEquals(2, c.completed());
        assertEquals(2 * 3600, c.completedDurationSeconds());
        assertEquals(75 + 60, c.completedTss()); // actual TSS when known, else the estimate
        assertEquals(1, c.skipped());
        assertEquals(1, c.missed());
        assertEquals(1, c.pending());
        assertEquals(4, c.due());
        assertEquals(50, c.compliancePercent()); // 2 completed out of 4 due
    }

    @Test
    void compute_givenPastPendingNotYetMarkedMissed_countsItAsDue() {
        CoachComplianceService.AthleteCompliance c = CoachComplianceService.compute("ath-1", "Ann", null,
                List.of(sw(TODAY.minusDays(1), ScheduleStatus.PENDING, null),
                        sw(TODAY.minusDays(2), ScheduleStatus.COMPLETED, 50)),
                trainings(), TODAY);
        assertEquals(50, c.compliancePercent());
    }

    @Test
    void compute_givenNothingDue_returnsNullCompliance() {
        CoachComplianceService.AthleteCompliance c = CoachComplianceService.compute("ath-1", "Ann", null,
                List.of(sw(TODAY.plusDays(1), ScheduleStatus.PENDING, null)), trainings(), TODAY);
        assertNull(c.compliancePercent());
        assertEquals(1, c.planned());

        CoachComplianceService.AthleteCompliance empty = CoachComplianceService.compute("ath-1", "Ann", null,
                List.of(), Map.of(), TODAY);
        assertEquals(0, empty.planned());
        assertNull(empty.compliancePercent());
    }
}
