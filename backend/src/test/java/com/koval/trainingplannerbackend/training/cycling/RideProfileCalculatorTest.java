package com.koval.trainingplannerbackend.training.cycling;

import com.koval.trainingplannerbackend.integration.strava.FitFileBuilder;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Rides built with the production {@link FitFileBuilder}, read back by {@link FitRideExtractor} and
 * profiled by {@link RideProfileCalculator}.
 */
class RideProfileCalculatorTest {

    /** Per-second ride: power and heart rate per second, with optional stops. */
    private static final class RideBuilder {
        final List<Integer> time = new ArrayList<>();
        final List<Integer> watts = new ArrayList<>();
        final List<Integer> hr = new ArrayList<>();
        int t = 0;

        RideBuilder ride(int seconds, int power, int bpm) {
            return ramp(seconds, power, bpm, bpm);
        }

        /** Constant power while heart rate drifts linearly from {@code bpmStart} to {@code bpmEnd}. */
        RideBuilder ramp(int seconds, int power, int bpmStart, int bpmEnd) {
            for (int i = 0; i < seconds; i++) {
                time.add(t++);
                watts.add(power);
                hr.add((int) Math.round(bpmStart + (bpmEnd - bpmStart) * (double) i / Math.max(1, seconds - 1)));
            }
            return this;
        }

        RideBuilder stop(int seconds) {
            t += seconds;
            return this;
        }

        byte[] fit() {
            Map<String, List<? extends Number>> streams = new HashMap<>();
            streams.put("time", time);
            streams.put("watts", watts);
            streams.put("heartrate", hr);
            return new FitFileBuilder().buildFromStreams(streams, "CYCLING",
                    LocalDateTime.of(2026, 11, 2, 7, 0), t, time.size(), 200, 140, 90, 8);
        }
    }

    private static RideProfile profileOf(RideBuilder ride) {
        return RideProfileCalculator.compute(FitRideExtractor.extract(ride.fit()));
    }

    @Test
    void extract_givenBuiltFit_readsPowerAndHeartRate() {
        RideSamples s = FitRideExtractor.extract(new RideBuilder().ride(120, 250, 150).fit());

        assertEquals(120, s.size());
        assertEquals(250, s.power()[10]);
        assertEquals(150, s.heartRate()[60]);
        assertEquals(119, s.timestamps()[119] - s.timestamps()[0]);
    }

    @Test
    void extract_givenGarbage_returnsEmpty() {
        assertEquals(0, FitRideExtractor.extract(new byte[]{1, 2, 3}).size());
        assertEquals(0, FitRideExtractor.extract(null).size());
    }

    @Test
    void steadyHour_givesWorkNpEfficiencyAndFlatDecoupling() {
        RideProfile p = profileOf(new RideBuilder().ride(3600, 200, 140));

        assertTrue(p.hasData());
        assertEquals(3600, p.movingSeconds());
        assertEquals(720.0, p.workKj(), 0.1);
        assertEquals(200.0, p.avgPower(), 0.1);
        assertEquals(200.0, p.normalizedPower(), 0.5);
        assertEquals(1.0, p.variabilityIndex(), 0.01);
        assertEquals(140.0, p.avgHeartRate(), 0.5);
        assertEquals(200.0 / 140, p.efficiencyFactor(), 0.01);
        assertEquals(0.0, p.decouplingPct(), 0.5);
        assertEquals(3600, p.powerHistogram().get(200));
        assertEquals(3600, p.heartRateHistogram().get(140));
    }

    @Test
    void heartRateDrift_atConstantPower_isPositiveDecoupling() {
        RideProfile p = profileOf(new RideBuilder().ramp(7200, 200, 130, 150));

        assertNotNull(p.decouplingPct());
        assertTrue(p.decouplingPct() > 5, "HR rising ~15 % at the same power: " + p.decouplingPct());
    }

    @Test
    void shortRide_hasNoEfficiencyNorDecoupling() {
        RideProfile p = profileOf(new RideBuilder().ride(900, 220, 150));

        assertNull(p.efficiencyFactor());
        assertNull(p.decouplingPct());
        assertNotNull(p.normalizedPower());
    }

    @Test
    void stop_isSqueezedOutOfMovingTime() {
        RideProfile p = profileOf(new RideBuilder().ride(600, 200, 140).stop(1800).ride(600, 200, 140));

        // 1200 s ridden; a 30 min café stop counts as one second.
        assertEquals(1201, p.movingSeconds(), 1);
        assertEquals(240.0, p.workKj(), 0.5);
    }

    @Test
    void durability_measuresBestEffortsAfterEachWorkLevel() {
        // 1 h at 300 W (1080 kJ), 5 min at 400 W, 1 h at 300 W (2280 kJ), 5 min at 350 W.
        RideProfile p = profileOf(new RideBuilder()
                .ride(3600, 300, 150).ride(300, 400, 170)
                .ride(3600, 300, 150).ride(300, 350, 170));

        RideProfile.DurabilityPoint fresh = p.durabilityAt(0);
        RideProfile.DurabilityPoint after1000 = p.durabilityAt(1000);
        RideProfile.DurabilityPoint after2000 = p.durabilityAt(2000);
        assertEquals(400.0, fresh.best5min(), 0.5);
        assertEquals(400.0, after1000.best5min(), 0.5, "the 400 W block starts after 1080 kJ");
        assertEquals(350.0, after2000.best5min(), 0.5, "only the final 350 W block starts after 2000 kJ");
        assertNull(p.durabilityAt(3000), "the ride never reached 3000 kJ");
    }

    @Test
    void rideWithoutPower_keepsHeartRateMetricsOnly() {
        RideSamples s = new RideSamples(seconds(1800), filled(1800, -1), filled(1800, 135));
        RideProfile p = RideProfileCalculator.compute(s);

        assertTrue(p.hasData());
        assertNull(p.workKj());
        assertNull(p.efficiencyFactor());
        assertTrue(p.powerHistogram().isEmpty());
        assertEquals(135.0, p.avgHeartRate(), 0.5);
        assertFalse(p.heartRateHistogram().isEmpty());
    }

    @Test
    void emptySamples_giveNoDataMarker() {
        RideProfile p = RideProfileCalculator.compute(RideSamples.empty());

        assertFalse(p.hasData());
        assertTrue(p.isCurrent());
    }

    private static long[] seconds(int n) {
        long[] t = new long[n];
        for (int i = 0; i < n; i++) t[i] = 1_000_000 + i;
        return t;
    }

    private static int[] filled(int n, int value) {
        int[] v = new int[n];
        java.util.Arrays.fill(v, value);
        return v;
    }
}
