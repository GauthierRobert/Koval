package com.koval.trainingplannerbackend.training.zone;

import com.koval.trainingplannerbackend.training.model.SportType;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.OptionalInt;

import static org.junit.jupiter.api.Assertions.*;

class HeartRateZoneClassifierTest {

    private static final ZoneSystem CYCLING_HR = ZoneUtils.getDefaultHeartRateZoneSystem(SportType.CYCLING);

    @Test
    void defaultHeartRateSystems_areAnchoredOnHeartRate() {
        for (SportType sport : SportType.values()) {
            ZoneSystem zs = ZoneUtils.getDefaultHeartRateZoneSystem(sport);
            assertTrue(zs.getReferenceType().isHeartRate(), sport + " default HR system");
            assertFalse(zs.getReferenceType().isPace());
        }
        assertEquals(ZoneReferenceType.THRESHOLD_HR, CYCLING_HR.getReferenceType());
        assertEquals(7, CYCLING_HR.getZones().size());
    }

    @Test
    void referenceBpm_picksLthrOrMaxHr() {
        assertEquals(OptionalInt.of(170), HeartRateZoneClassifier.referenceBpm(ZoneReferenceType.THRESHOLD_HR, 170, 190));
        assertEquals(OptionalInt.of(190), HeartRateZoneClassifier.referenceBpm(ZoneReferenceType.MAX_HR, 170, 190));
        assertTrue(HeartRateZoneClassifier.referenceBpm(ZoneReferenceType.FTP, 170, 190).isEmpty());
        assertTrue(HeartRateZoneClassifier.referenceBpm(ZoneReferenceType.THRESHOLD_HR, null, 190).isEmpty());
    }

    @Test
    void classify_mapsPercentOfLthrToFrielZones() {
        List<Zone> zones = CYCLING_HR.getZones();
        assertEquals("Z1", zones.get(HeartRateZoneClassifier.classify(120, 170, zones)).label()); // 71%
        assertEquals("Z2", zones.get(HeartRateZoneClassifier.classify(145, 170, zones)).label()); // 85%
        assertEquals("Z4", zones.get(HeartRateZoneClassifier.classify(165, 170, zones)).label()); // 97%
        assertEquals("Z5a", zones.get(HeartRateZoneClassifier.classify(170, 170, zones)).label()); // 100%
        assertEquals("Z5c", zones.get(HeartRateZoneClassifier.classify(240, 170, zones)).label(), "Above the top zone");
        assertEquals(-1, HeartRateZoneClassifier.classify(0, 170, zones), "Missing sample");
    }

    @Test
    void timeInZones_sumsSampleDurations() {
        List<Integer> samples = List.of(120, 120, 145, 0, 170, 170, 170);

        List<HeartRateZoneClassifier.ZoneTime> times = HeartRateZoneClassifier.timeInZones(samples, 1, CYCLING_HR, 170);

        assertEquals(7, times.size());
        assertEquals(2, times.get(0).seconds());
        assertEquals(1, times.get(1).seconds());
        assertEquals(3, times.get(4).seconds());
        assertEquals(6, times.stream().mapToInt(HeartRateZoneClassifier.ZoneTime::seconds).sum(), "Dropouts not counted");
    }
}
