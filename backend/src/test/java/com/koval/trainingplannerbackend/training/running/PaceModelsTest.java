package com.koval.trainingplannerbackend.training.running;

import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.running.RunProfileService.ProfiledRun;
import com.koval.trainingplannerbackend.training.running.dto.CriticalSpeed;
import com.koval.trainingplannerbackend.training.running.dto.PaceRecord;
import com.koval.trainingplannerbackend.training.running.dto.RacePrediction;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PaceModelsTest {

    private static final LocalDate DAY = LocalDate.of(2026, 11, 2);

    private static CompletedSession session(String id, LocalDate day) {
        CompletedSession s = new CompletedSession();
        s.setId(id);
        s.setTitle("Run " + id);
        s.setSportType("RUNNING");
        s.setCompletedAt(day.atTime(7, 0));
        return s;
    }

    /** Records whose speeds follow the critical speed model exactly: v(t) = cs + d′ / t. */
    private static List<PaceRecord> modelRecords(double cs, double dPrime) {
        CompletedSession s = session("a", DAY);
        return Arrays.stream(RunProfileCalculator.CURVE_DURATIONS)
                .mapToObj(t -> PaceRecord.of(t, cs + dPrime / t, s))
                .toList();
    }

    @Test
    void criticalSpeed_givenModelEfforts_recoversCsAndDPrime() {
        CriticalSpeed cs = PaceModels.criticalSpeed(modelRecords(4.0, 200));

        assertNotNull(cs);
        assertEquals(4.0, cs.speedMps(), 0.01);
        assertEquals(250, cs.paceSecondsPerKm());
        assertEquals(200, cs.dPrimeMeters(), 2);
        assertEquals(List.of(180, 300, 600, 720, 1200), cs.durationsUsed());
        assertEquals(1.0, cs.r2(), 1e-3);
    }

    @Test
    void criticalSpeed_givenOnlyShortWindow_isNull() {
        CompletedSession s = session("a", DAY);
        assertNull(PaceModels.criticalSpeed(List.of(PaceRecord.of(180, 4.8, s), PaceRecord.of(300, 4.5, s))));
    }

    @Test
    void criticalSpeed_givenFlatEasyEfforts_isNull() {
        // Every best effort at the same easy pace: no D′, so the line says nothing about threshold.
        CompletedSession s = session("a", DAY);
        List<PaceRecord> flat = Arrays.stream(PaceModels.CS_DURATIONS)
                .mapToObj(t -> PaceRecord.of(t, 3.0, s)).toList();
        assertNull(PaceModels.criticalSpeed(flat));
    }

    @Test
    void predictions_useRiegelFromClosestEffort() {
        List<RacePrediction> predictions = PaceModels.predictions(modelRecords(4.0, 200));

        RacePrediction tenK = predictions.stream().filter(p -> p.race().equals("TEN_K")).findFirst().orElseThrow();
        // Closest effort to 10 km is the 45 min one: 2700 × (4 + 200/2700) = 11 000 m.
        assertEquals(2700, tenK.basisDurationSeconds());
        double expected = 2700 * Math.pow(10000 / (2700 * (4.0 + 200.0 / 2700)), 1.06);
        assertEquals(expected, tenK.timeSeconds(), 1);
        assertEquals("HIGH", tenK.confidence());
        assertEquals(4, predictions.size());
    }

    @Test
    void predictions_givenOnlyShortEfforts_leaveFarRacesOutOrLow() {
        CompletedSession s = session("a", DAY);
        List<RacePrediction> predictions = PaceModels.predictions(List.of(PaceRecord.of(300, 4.5, s)));

        // 5 min at 4.5 m/s = 1350 m: the marathon is 31× further, too far to extrapolate.
        assertTrue(predictions.stream().noneMatch(p -> p.race().equals("MARATHON")));
        assertTrue(predictions.stream().noneMatch(p -> p.race().equals("HALF_MARATHON")));
        assertEquals("MEDIUM", confidenceOf(predictions, "FIVE_K")); // 3.7× the effort
        assertEquals("LOW", confidenceOf(predictions, "TEN_K"));     // 7.4× the effort
    }

    private static String confidenceOf(List<RacePrediction> predictions, String race) {
        return predictions.stream().filter(p -> p.race().equals(race)).findFirst().orElseThrow().confidence();
    }

    @Test
    void bestEfforts_keepFastestRunPerDuration() {
        Map<Integer, Double> slow = new LinkedHashMap<>(Map.of(300, 3.5, 1200, 3.4));
        Map<Integer, Double> fast = new LinkedHashMap<>(Map.of(300, 4.2));
        List<ProfiledRun> runs = List.of(
                new ProfiledRun(session("slow", DAY), new RunProfile(1, slow, null, null, null, null, null, null, null, null, Map.of())),
                new ProfiledRun(session("fast", DAY.plusDays(1)), new RunProfile(1, fast, null, null, null, null, null, null, null, null, Map.of())),
                new ProfiledRun(session("nofile", DAY.plusDays(2)), null));

        List<PaceRecord> best = PaceModels.bestEfforts(runs);

        assertEquals(2, best.size());
        assertEquals("fast", best.get(0).sessionId());
        assertEquals(300, best.get(0).durationSeconds());
        assertEquals("slow", best.get(1).sessionId());
        assertEquals(1200 * 3.4, best.get(1).distanceMeters(), 0.1);
    }
}
