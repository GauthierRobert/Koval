package com.koval.trainingplannerbackend.training.zone;

import java.util.ArrayList;
import java.util.List;
import java.util.OptionalInt;

/**
 * Classifies heart-rate samples into the zones of a heart-rate {@link ZoneSystem} (zones in % of
 * LTHR or of max HR) and totals the time spent in each zone.
 */
public final class HeartRateZoneClassifier {

    private HeartRateZoneClassifier() {}

    /** Seconds spent in one zone. */
    public record ZoneTime(String label, String description, int seconds) {}

    /**
     * The bpm a heart-rate zone system is anchored on: LTHR for {@code THRESHOLD_HR}, max HR for
     * {@code MAX_HR}; empty when the reference is not a heart rate or is unknown.
     */
    public static OptionalInt referenceBpm(ZoneReferenceType type, Integer lthr, Integer maxHr) {
        Integer bpm = switch (type) {
            case THRESHOLD_HR -> lthr;
            case MAX_HR -> maxHr;
            default -> null;
        };
        return bpm != null && bpm > 0 ? OptionalInt.of(bpm) : OptionalInt.empty();
    }

    /**
     * Index of the zone {@code bpm} falls in. Values between two zones' integer bounds go to the
     * closest one; below the first zone → first, above the last → last. -1 for a missing sample.
     */
    public static int classify(int bpm, int referenceBpm, List<Zone> zones) {
        if (bpm <= 0 || referenceBpm <= 0 || zones == null || zones.isEmpty()) return -1;
        long percent = Math.round(bpm * 100.0 / referenceBpm);
        for (int i = 0; i < zones.size(); i++) {
            if (percent <= zones.get(i).high()) return i;
        }
        return zones.size() - 1;
    }

    /**
     * Time in each zone for heart-rate samples recorded every {@code sampleSeconds} seconds.
     * Missing samples (0 or negative) are not counted.
     */
    public static List<ZoneTime> timeInZones(List<Integer> samples, int sampleSeconds,
                                             ZoneSystem zoneSystem, int referenceBpm) {
        List<Zone> zones = zoneSystem.getZones();
        int[] seconds = new int[zones.size()];
        for (Integer bpm : samples) {
            int idx = bpm == null ? -1 : classify(bpm, referenceBpm, zones);
            if (idx >= 0) seconds[idx] += sampleSeconds;
        }
        List<ZoneTime> result = new ArrayList<>(zones.size());
        for (int i = 0; i < zones.size(); i++) {
            result.add(new ZoneTime(zones.get(i).label(), zones.get(i).description(), seconds[i]));
        }
        return result;
    }
}
