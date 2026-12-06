package com.koval.trainingplannerbackend.training.analytics;

import com.koval.trainingplannerbackend.training.analytics.dto.DurabilityLevel;
import com.koval.trainingplannerbackend.training.cycling.RideProfile;
import com.koval.trainingplannerbackend.training.cycling.RideProfile.DurabilityPoint;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Critical power fit, durability aggregation and explorer metric reading. */
class PowerTrendMathTest {

    @Test
    void criticalPower_givenEffortsOnTheModel_recoversCpAndWPrime() {
        // CP 280 W, W′ 20 kJ → P(t) = 280 + 20000 / t
        Map<Integer, Double> best = Map.of(300, 280 + 20000 / 300.0, 600, 280 + 20000 / 600.0, 1200, 280 + 20000 / 1200.0);

        CriticalPowerModel.Fit fit = CriticalPowerModel.fit(best);

        assertEquals(280, fit.cp());
        assertEquals(20000, fit.wPrimeJoules(), 1);
    }

    @Test
    void criticalPower_withOneEffortOrFlatCurve_isNull() {
        assertNull(CriticalPowerModel.fit(Map.of(300, 300.0)));
        // Flat curve: W′ would be 0.
        assertNull(CriticalPowerModel.fit(Map.of(300, 250.0, 600, 250.0, 1200, 250.0)));
    }

    @Test
    void durabilityLevels_takeTheBestPerLevelAndTheDropAgainstFresh() {
        RideProfile a = ride(new DurabilityPoint(0, 400.0, 320.0), new DurabilityPoint(1000, 380.0, 300.0));
        RideProfile b = ride(new DurabilityPoint(0, 390.0, 330.0), new DurabilityPoint(1000, 360.0, null),
                new DurabilityPoint(2000, 340.0, 280.0));

        List<DurabilityLevel> levels = PowerTrendService.levels(List.of(a, b));

        assertEquals(3, levels.size());
        assertEquals(400.0, levels.get(0).best5min());
        assertEquals(330.0, levels.get(0).best20min());
        assertNull(levels.get(0).drop5Pct());
        assertEquals(380.0, levels.get(1).best5min());
        assertEquals(2, levels.get(1).rides());
        assertEquals(5.0, levels.get(1).drop5Pct(), 0.01);
        assertEquals(15.0, levels.get(2).drop5Pct(), 0.01);
        assertEquals(1, levels.get(2).rides());
    }

    @Test
    void explorerMetrics_readRideProfileAndCurve() {
        CompletedSession s = new CompletedSession();
        s.setSportType("CYCLING");
        s.setTss(85.0);
        s.setAvgHR(0); // no heart rate recorded
        s.setPowerCurve(Map.of(300, 350.0, 1200, 300.0));
        RideProfile p = ride(new DurabilityPoint(0, 350.0, 300.0), new DurabilityPoint(1000, 315.0, 290.0));
        ExplorerMetric.Context ctx = new ExplorerMetric.Context(s, p, null);

        assertEquals(85.0, ExplorerMetric.TSS.read(ctx));
        assertNull(ExplorerMetric.AVG_HEART_RATE.read(ctx), "0 means not recorded");
        assertEquals(350.0, ExplorerMetric.BEST_5_MIN.read(ctx));
        assertEquals(90.0, ExplorerMetric.DURABILITY_1000.read(ctx));
        assertNull(ExplorerMetric.DURABILITY_2000.read(ctx));
        assertNull(ExplorerMetric.RUN_EFFICIENCY.read(ctx));
    }

    @Test
    void explorerMetricKeys_areUniqueAndResolvable() {
        for (ExplorerMetric m : ExplorerMetric.values()) {
            assertEquals(m, ExplorerMetric.byKey(m.key()).orElseThrow());
        }
        assertTrue(ExplorerMetric.byKey("password").isEmpty());
    }

    private static RideProfile ride(DurabilityPoint... points) {
        return new RideProfile(RideProfile.CURRENT_VERSION, 3600, 1000.0, 250.0, 260.0, 1.04, 140.0, 170,
                1.8, 3.0, Map.of(), Map.of(), List.of(points));
    }
}
