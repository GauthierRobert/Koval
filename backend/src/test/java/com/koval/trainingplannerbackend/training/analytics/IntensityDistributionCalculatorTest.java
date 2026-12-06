package com.koval.trainingplannerbackend.training.analytics;

import com.koval.trainingplannerbackend.training.analytics.IntensityDistributionCalculator.Split;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class IntensityDistributionCalculatorTest {

    @Test
    void split_powerBands_countByMidpointAroundFtp() {
        // FTP 300: Z1 < 225 W, Z2 225–300 W, Z3 > 300 W.
        Map<Integer, Integer> histogram = Map.of(0, 100, 210, 50, 220, 40, 290, 30, 300, 20, 400, 10);

        Split s = IntensityDistributionCalculator.split(histogram, 10, 300, IntensityDistributionCalculator.POWER_LOWER);

        assertEquals(150, s.z1()); // 0–9 W and 210–219 W
        assertEquals(70, s.z2());  // 220–229 (mid 225), 290–299
        assertEquals(30, s.z3());  // 300–309 (mid 305), 400+
    }

    @Test
    void split_heartRate_usesLthrBoundaries() {
        // LTHR 170: Z1 < 151.3 bpm, Z3 > 170 bpm.
        Split s = IntensityDistributionCalculator.split(Map.of(140, 60, 151, 10, 152, 20, 170, 5, 171, 7),
                1, 170, IntensityDistributionCalculator.HEART_RATE_LOWER);

        assertEquals(70, s.z1());
        assertEquals(25, s.z2());
        assertEquals(7, s.z3());
    }

    @Test
    void split_withoutThreshold_isEmpty() {
        assertEquals(0, IntensityDistributionCalculator.split(Map.of(200, 10), 10, 0, 0.75).total());
    }

    @Test
    void model_namesTheDistribution() {
        assertEquals(IntensityModel.POLARIZED, IntensityDistributionCalculator.model(new Split(8000, 500, 1500)));
        assertEquals(IntensityModel.PYRAMIDAL, IntensityDistributionCalculator.model(new Split(7000, 2000, 1000)));
        assertEquals(IntensityModel.THRESHOLD, IntensityDistributionCalculator.model(new Split(3000, 5000, 2000)));
        assertEquals(IntensityModel.HIGH_INTENSITY, IntensityDistributionCalculator.model(new Split(2000, 1000, 4000)));
        assertNull(IntensityDistributionCalculator.model(new Split(1000, 100, 100)), "under an hour");
    }

    @Test
    void polarizationIndex_followsTreff() {
        // 80 % / 5 % / 15 %: log10(16 × 0.15 × 100) = 2.38
        assertEquals(2.38, IntensityDistributionCalculator.polarizationIndex(new Split(8000, 500, 1500)), 0.01);
        assertEquals(0.0, IntensityDistributionCalculator.polarizationIndex(new Split(9000, 1000, 0)));
        assertNull(IntensityDistributionCalculator.polarizationIndex(IntensityDistributionCalculator.EMPTY));
    }
}
