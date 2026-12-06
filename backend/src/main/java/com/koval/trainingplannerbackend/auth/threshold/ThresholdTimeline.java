package com.koval.trainingplannerbackend.auth.threshold;

import com.koval.trainingplannerbackend.auth.User;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

/**
 * An athlete's threshold history, resolved per date. For each threshold the value on a date is the
 * latest entry effective on or before it; before the first entry, the earliest known value (the
 * athlete had it before history was kept); without any entry, the user's current value.
 */
public final class ThresholdTimeline {

    private static final Comparator<ThresholdHistoryEntry> CHRONOLOGICAL =
            Comparator.comparing(ThresholdHistoryEntry::getEffectiveFrom)
                    .thenComparing(ThresholdHistoryEntry::getRecordedAt,
                            Comparator.nullsFirst(Comparator.naturalOrder()));

    private final Map<ThresholdType, List<ThresholdHistoryEntry>> byType = new EnumMap<>(ThresholdType.class);
    private final Map<ThresholdType, Integer> current;

    public ThresholdTimeline(User user, List<ThresholdHistoryEntry> entries) {
        this.current = ThresholdType.snapshotOf(user);
        for (ThresholdHistoryEntry e : entries) {
            if (e.getType() == null || e.getEffectiveFrom() == null) continue;
            byType.computeIfAbsent(e.getType(), t -> new ArrayList<>()).add(e);
        }
        byType.values().forEach(list -> list.sort(CHRONOLOGICAL));
    }

    /** The value of {@code type} valid on {@code date} (null when unset or the date is null → current). */
    public Integer valueAt(ThresholdType type, LocalDate date) {
        List<ThresholdHistoryEntry> entries = byType.get(type);
        if (entries == null || entries.isEmpty() || date == null) return current.get(type);
        ThresholdHistoryEntry match = entries.getFirst();
        for (ThresholdHistoryEntry e : entries) {
            if (e.getEffectiveFrom().isAfter(date)) break;
            match = e;
        }
        return match.getValue();
    }

    /** Every reference used by load computation, as valid on {@code date}. */
    public ThresholdSnapshot at(LocalDate date) {
        return new ThresholdSnapshot(
                valueAt(ThresholdType.FTP, date),
                valueAt(ThresholdType.THRESHOLD_PACE, date),
                valueAt(ThresholdType.CSS, date),
                valueAt(ThresholdType.LTHR, date),
                valueAt(ThresholdType.MAX_HR, date),
                valueAt(ThresholdType.RESTING_HR, date));
    }
}
