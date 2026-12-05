package com.koval.trainingplannerbackend.training.running;

import org.junit.jupiter.api.Test;

import java.util.Arrays;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Same cases as the frontend's decoupling-stream.spec.ts: both sides must agree. */
class AerobicSignalTest {

    @Test
    void gradeFactor_ratesSlopesByTheirCost() {
        assertEquals(1.0, AerobicSignal.gradeFactor(0), 1e-9);
        assertEquals(1.0, AerobicSignal.gradeFactor(0.005), 1e-9);
        assertEquals(1.27, AerobicSignal.gradeFactor(0.06), 1e-9);
        assertEquals(0.865, AerobicSignal.gradeFactor(-0.06), 1e-9);
        assertEquals(AerobicSignal.gradeFactor(-0.1), AerobicSignal.gradeFactor(-0.3), 1e-9);
        assertEquals(AerobicSignal.gradeFactor(0.2), AerobicSignal.gradeFactor(0.5), 1e-9);
    }

    @Test
    void cleanHeartRate_smoothsSpikesAndDropsImpossibleValues() {
        int[] cleaned = AerobicSignal.cleanHeartRate(new int[]{140, 141, 210, 142, 140});
        assertTrue(Arrays.stream(cleaned).max().orElseThrow() <= 142);
        assertArrayEquals(new int[]{0, 0, 0, 150}, AerobicSignal.cleanHeartRate(new int[]{0, 25, 250, 150}));
    }

    @Test
    void cooldownStart_findsTheEasyTail_cappedAtTenMinutes() {
        double[] out = new double[3400];
        Arrays.fill(out, 0, 3000, 200);
        Arrays.fill(out, 3000, 3400, 80);
        assertTrue(Math.abs(AerobicSignal.cooldownStart(out, 0, out.length) - 3000) <= 10);

        double[] steady = new double[3000];
        Arrays.fill(steady, 200);
        assertEquals(3000, AerobicSignal.cooldownStart(steady, 0, 3000));

        double[] longTail = new double[4200];
        Arrays.fill(longTail, 0, 3000, 200);
        Arrays.fill(longTail, 3000, 4200, 80);
        assertEquals(4200 - 600, AerobicSignal.cooldownStart(longTail, 0, longTail.length));
    }

    @Test
    void gradeFactors_needAltitude() {
        double[] dist = new double[100];
        double[] alt = new double[100];
        for (int i = 0; i < 100; i++) dist[i] = i * 3.0;
        Arrays.fill(alt, Double.NaN);
        assertNull(AerobicSignal.gradeFactors(dist, alt));

        Arrays.fill(alt, 50);
        double[] flat = AerobicSignal.gradeFactors(dist, alt);
        assertTrue(Arrays.stream(flat).allMatch(f -> f == 1.0));
    }
}
