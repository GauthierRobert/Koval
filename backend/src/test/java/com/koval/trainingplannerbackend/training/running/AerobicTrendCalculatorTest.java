package com.koval.trainingplannerbackend.training.running;

import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.running.RunProfileService.ProfiledRun;
import com.koval.trainingplannerbackend.training.running.dto.AerobicRun;
import com.koval.trainingplannerbackend.training.running.dto.AerobicTrend;
import com.koval.trainingplannerbackend.training.running.dto.AerobicWeek;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AerobicTrendCalculatorTest {

    private static final LocalDate MONDAY = LocalDate.of(2026, 10, 5);

    private static ProfiledRun run(String id, LocalDate day, int steadySec, double hr, double efficiency,
                                   Double decoupling, Integer maxHr, Double variability, Double climb) {
        CompletedSession s = new CompletedSession();
        s.setId(id);
        s.setTitle(id);
        s.setSportType("RUNNING");
        s.setCompletedAt(day.atTime(7, 0));
        s.setTotalDistance(10000.0);
        RunProfile p = new RunProfile(1, Map.of(60, 3.5), steadySec, efficiency * hr / 60, hr, efficiency,
                decoupling, maxHr, variability, climb, Map.of());
        return new ProfiledRun(s, p);
    }

    private static ProfiledRun easy(String id, LocalDate day, double efficiency) {
        return run(id, day, 2400, 140, efficiency, 3.0, 150, 0.04, 5.0);
    }

    @Test
    void classify_excludesRunsThatCannotBeCompared() {
        int ceiling = AerobicTrendCalculator.ceiling(190); // 162 bpm

        assertEquals("TOO_SHORT", AerobicTrendCalculator.classify(
                run("short", MONDAY, 900, 140, 1.3, null, 150, 0.04, 5.0), ceiling).exclusion());
        assertEquals("TOO_HARD", AerobicTrendCalculator.classify(
                run("tempo", MONDAY, 2400, 170, 1.4, 4.0, 180, 0.04, 5.0), ceiling).exclusion());
        assertEquals("UNSTEADY", AerobicTrendCalculator.classify(
                run("intervals", MONDAY, 2400, 150, 1.3, 4.0, 180, 0.3, 5.0), ceiling).exclusion());
        assertEquals("HILLY", AerobicTrendCalculator.classify(
                run("trail", MONDAY, 2400, 140, 1.1, 4.0, 160, 0.08, 40.0), ceiling).exclusion());
        assertEquals("NO_DATA", AerobicTrendCalculator.classify(
                new ProfiledRun(easy("x", MONDAY, 1.2).session(), null), ceiling).exclusion());

        AerobicRun ok = AerobicTrendCalculator.classify(easy("easy", MONDAY, 1.3), ceiling);
        assertTrue(ok.included());
        assertNull(ok.exclusion());
        assertEquals(140, ok.avgHeartRate());
    }

    @Test
    void maxHeartRate_isHighestAcrossRuns() {
        List<ProfiledRun> runs = List.of(easy("a", MONDAY, 1.2),
                run("b", MONDAY, 2400, 170, 1.4, 4.0, 188, 0.04, 5.0),
                new ProfiledRun(easy("c", MONDAY, 1.2).session(), null));

        assertEquals(188, AerobicTrendCalculator.maxHeartRate(runs));
        assertEquals(160, AerobicTrendCalculator.ceiling(188));
    }

    @Test
    void trend_givenSteadyImprovement_reportsPositiveChange() {
        List<AerobicRun> runs = new ArrayList<>();
        for (int w = 0; w < 8; w++) {
            runs.add(AerobicTrendCalculator.classify(easy("r" + w, MONDAY.plusWeeks(w), 1.20 + w * 0.01), 160));
        }

        AerobicTrend trend = AerobicTrendCalculator.trend(runs);

        assertEquals(1.20, trend.startEfficiency(), 1e-3);
        assertEquals(1.27, trend.endEfficiency(), 1e-3);
        assertEquals(5.8, trend.changePct(), 0.1);
        assertEquals(49, trend.spanDays());
        assertEquals(8, trend.runs());
    }

    @Test
    void trend_givenTooFewRuns_isNull() {
        List<AerobicRun> runs = List.of(
                AerobicTrendCalculator.classify(easy("a", MONDAY, 1.2), 160),
                AerobicTrendCalculator.classify(easy("b", MONDAY.plusWeeks(3), 1.3), 160));

        assertNull(AerobicTrendCalculator.trend(runs));
    }

    @Test
    void weeks_groupCountedRunsByMondayWithMedians() {
        List<AerobicRun> runs = List.of(
                AerobicTrendCalculator.classify(easy("a", MONDAY, 1.20), 160),
                AerobicTrendCalculator.classify(easy("b", MONDAY.plusDays(2), 1.30), 160),
                AerobicTrendCalculator.classify(easy("c", MONDAY.plusDays(6), 1.40), 160),
                AerobicTrendCalculator.classify(easy("d", MONDAY.plusDays(7), 1.25), 160),
                AerobicTrendCalculator.classify(run("hard", MONDAY.plusDays(8), 2400, 175, 1.5, 4.0, 185, 0.04, 5.0), 160));

        List<AerobicWeek> weeks = AerobicTrendCalculator.weeks(runs);

        assertEquals(2, weeks.size());
        assertEquals(MONDAY, weeks.get(0).weekStart());
        assertEquals(1.30, weeks.get(0).efficiency(), 1e-3);
        assertEquals(3, weeks.get(0).runs());
        assertEquals(1, weeks.get(1).runs());
        assertEquals(3.0, weeks.get(1).decouplingPct());
        assertFalse(runs.get(4).included());
    }
}
