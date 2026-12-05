package com.koval.trainingplannerbackend.training.running;

import com.koval.trainingplannerbackend.integration.strava.FitFileBuilder;
import org.junit.jupiter.api.Test;

import java.io.InputStream;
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
 * Runs FIT files through {@link FitRunExtractor} and {@link RunProfileCalculator}: synthetic runs
 * built with the production {@link FitFileBuilder} (the files Strava imports are stored as), and
 * a real watch export.
 */
class RunProfileCalculatorTest {

    /** Per-second run: speed (m/s), heart rate and altitude per second, with optional stops. */
    private static final class RunBuilder {
        final List<Integer> time = new ArrayList<>();
        final List<Double> distance = new ArrayList<>();
        final List<Double> speed = new ArrayList<>();
        final List<Integer> hr = new ArrayList<>();
        final List<Double> altitude = new ArrayList<>();
        int t = 0;
        double d = 0;
        double alt = 100;

        RunBuilder run(int seconds, double mps, int bpm) {
            return run(seconds, mps, bpm, 0);
        }

        RunBuilder run(int seconds, double mps, int bpm, double climbPerSecond) {
            for (int i = 0; i < seconds; i++) {
                time.add(t++);
                d += mps;
                alt += climbPerSecond;
                distance.add(d);
                speed.add(mps);
                hr.add(bpm);
                altitude.add(alt);
            }
            return this;
        }

        /** A watch auto-pause: no records for the gap. */
        RunBuilder stop(int seconds) {
            t += seconds;
            return this;
        }

        byte[] fit() {
            Map<String, List<? extends Number>> streams = new HashMap<>();
            streams.put("time", time);
            streams.put("distance", distance);
            streams.put("velocity_smooth", speed);
            streams.put("heartrate", hr);
            streams.put("altitude", altitude);
            return new FitFileBuilder().buildFromStreams(streams, "RUNNING",
                    LocalDateTime.of(2026, 11, 2, 7, 0), t, time.size(), 0, 140, 170, d / t);
        }
    }

    private static RunProfile profileOf(RunBuilder run) {
        return RunProfileCalculator.compute(FitRunExtractor.extract(run.fit()));
    }

    @Test
    void extract_givenBuiltFit_readsEveryRecord() {
        RunSamples s = FitRunExtractor.extract(new RunBuilder().run(120, 3.0, 150).fit());

        assertEquals(120, s.size());
        assertEquals(3.0, s.speed()[0], 1e-3);
        assertEquals(150, s.heartRate()[60]);
        assertEquals(360.0, s.distance()[119], 0.01);
        assertEquals(119, s.timestamps()[119] - s.timestamps()[0]);
    }

    @Test
    void paceCurve_givenFastBlockInsideEasyRun_peaksAtTheBlock() {
        RunProfile p = profileOf(new RunBuilder().run(900, 3.0, 140).run(300, 4.5, 175).run(900, 3.0, 145));

        Map<Integer, Double> curve = p.paceCurve();
        assertEquals(4.5, curve.get(300), 1e-3);
        assertEquals(4.5, curve.get(180), 1e-3);
        // 10 min: 5 min at 4.5 then 5 min at 3.0
        assertEquals(3.75, curve.get(600), 1e-2);
        assertFalse(curve.containsKey(2700), "the run is only 35 min long");
    }

    @Test
    void paceCurve_givenAutoPause_doesNotCountTheStopAgainstTheEffort() {
        RunProfile p = profileOf(new RunBuilder().run(700, 4.0, 170).stop(120).run(700, 4.0, 170));

        // Counted as elapsed time, the 2 min stop would pull the best 20 min down to ~3.6 m/s.
        assertEquals(4.0, p.paceCurve().get(1200), 0.01);
    }

    @Test
    void steadyEasyRun_hasEfficiencyAndNoDecoupling() {
        RunProfile p = profileOf(new RunBuilder().run(3600, 3.0, 140));

        assertNotNull(p.efficiency());
        assertEquals(3.0 * 60 / 140, p.efficiency(), 1e-3);
        assertEquals(0.0, p.decouplingPct(), 0.05);
        assertEquals(140, p.maxHeartRate());
        assertEquals(0.0, p.paceVariability(), 1e-3);
        assertEquals(0.0, p.climbPerKm(), 0.1);
        assertTrue(p.steadySeconds() >= 3000, "warm-up of at most 10 min is dropped");
    }

    @Test
    void heartRateDrift_showsAsPositiveDecoupling() {
        // Same pace throughout, heart rate 140 then 154 (+10 %) in the second half.
        RunProfile p = profileOf(new RunBuilder().run(360, 3.0, 140).run(1620, 3.0, 140).run(1620, 3.0, 154));

        assertEquals(9.1, p.decouplingPct(), 0.3);
    }

    @Test
    void coolDown_isLeftOutOfTheDecoupling() {
        // Steady run, then a 7 min walk-jog with a heart rate that stays high (under the 15 % cap).
        RunProfile p = profileOf(new RunBuilder().run(3600, 3.0, 140).run(420, 1.5, 135));

        assertEquals(0.0, p.decouplingPct(), 0.3);
        assertTrue(p.steadySeconds() <= 3600 - 360, "steady " + p.steadySeconds());
    }

    @Test
    void climbAndDescent_doNotReadAsDrift() {
        // Same effort throughout: slower up a 6 % climb, faster back down, in the second half.
        double up = 3.0 / AerobicSignal.gradeFactor(0.06);
        double down = 3.0 / AerobicSignal.gradeFactor(-0.06);
        RunProfile p = profileOf(new RunBuilder()
                .run(2200, 3.0, 150)
                .run(500, up, 150, up * 0.06)
                .run(500, down, 150, -down * 0.06)
                .run(400, 3.0, 150));

        assertEquals(0.0, p.decouplingPct(), 2.0);
    }

    @Test
    void standingStill_andHeartRateSpikes_doNotCount() {
        // A 5 min stop without auto-pause (watch still recording) and a strap spike every 7 min.
        RunBuilder run = new RunBuilder().run(1800, 3.0, 145).run(300, 0.0, 100);
        for (int i = 0; i < 4; i++) run.run(1, 3.0, 215).run(419, 3.0, 145);
        RunProfile p = profileOf(run);

        assertEquals(0.0, p.decouplingPct(), 0.3);
        assertEquals(145, p.avgHeartRate(), 0.5);
    }

    @Test
    void intervals_showHighPaceVariability() {
        RunBuilder run = new RunBuilder().run(600, 3.0, 140);
        for (int i = 0; i < 6; i++) run.run(180, 5.0, 175).run(120, 2.0, 150);
        RunProfile p = profileOf(run);

        assertTrue(p.paceVariability() > AerobicTrendCalculator.MAX_PACE_VARIABILITY,
                "variability " + p.paceVariability());
    }

    @Test
    void climbing_isMeasuredPerKilometer() {
        // 3 km at 3 m/s climbing 0.05 m per second: 50 m over 1 km.
        RunProfile p = profileOf(new RunBuilder().run(1000, 3.0, 150, 0.05));

        assertEquals(50.0 / 3, p.climbPerKm(), 1.5);
    }

    @Test
    void runWithoutHeartRate_keepsCurveButNoAerobicFigures() {
        RunProfile p = profileOf(new RunBuilder().run(1800, 3.2, 0));

        assertEquals(3.2, p.paceCurve().get(600), 1e-3);
        assertNull(p.efficiency());
        assertNull(p.avgHeartRate());
        assertNull(p.maxHeartRate());
    }

    @Test
    void malformedFile_givesNoData() {
        RunProfile p = RunProfileCalculator.compute(FitRunExtractor.extract(new byte[]{1, 2, 3}));

        assertTrue(p.paceCurve().isEmpty());
        assertTrue(p.isCurrent());
    }

    @Test
    void realWatchExport_givesPlausibleRunningFigures() throws Exception {
        byte[] fit;
        try (InputStream in = getClass().getClassLoader().getResourceAsStream("fit/morning_run_strava.fit")) {
            assertNotNull(in);
            fit = in.readAllBytes();
        }
        RunSamples samples = FitRunExtractor.extract(fit);
        RunProfile p = RunProfileCalculator.compute(samples);

        assertTrue(samples.size() > 100, "records: " + samples.size());
        assertFalse(p.paceCurve().isEmpty());
        double previous = Double.MAX_VALUE;
        for (double speed : p.paceCurve().values()) {
            assertTrue(speed > 1.5 && speed < 8, "running speed out of range: " + speed);
            assertTrue(speed <= previous + 1e-9, "best pace cannot get faster over a longer duration");
            previous = speed;
        }
    }
}
