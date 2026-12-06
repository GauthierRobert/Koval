package com.koval.trainingplannerbackend.auth.threshold;

import com.koval.trainingplannerbackend.auth.User;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * Keeps the dated history of an athlete's threshold references (FTP, threshold pace, CSS, heart
 * rate references, weight) and resolves the values valid on a date, so session load is computed
 * against the threshold the athlete had when the session was done.
 */
@Service
public class ThresholdHistoryService {

    private final ThresholdHistoryRepository repository;

    public ThresholdHistoryService(ThresholdHistoryRepository repository) {
        this.repository = repository;
    }

    /** One history entry as returned by the API. */
    public record ThresholdHistoryItem(ThresholdType type, Integer value, LocalDate effectiveFrom,
                                       ThresholdSource source, Instant recordedAt) {
        static ThresholdHistoryItem from(ThresholdHistoryEntry e) {
            return new ThresholdHistoryItem(e.getType(), e.getValue(), e.getEffectiveFrom(),
                    e.getSource(), e.getRecordedAt());
        }
    }

    /**
     * Appends an entry, effective today, for every threshold whose value differs between
     * {@code before} and the saved {@code user}. The first change of a threshold that already had a
     * value also records that earlier value as a baseline, so older sessions keep their reference.
     *
     * @param before    {@link ThresholdType#snapshotOf} taken before the change
     * @param changedBy the user making the change (athlete or coach)
     * @return the types that changed
     */
    public Set<ThresholdType> recordChanges(User user, Map<ThresholdType, Integer> before,
                                            ThresholdSource source, String changedBy) {
        Set<ThresholdType> changed = EnumSet.noneOf(ThresholdType.class);
        for (ThresholdType type : ThresholdType.values()) {
            if (!Objects.equals(before.get(type), type.currentValue(user))) changed.add(type);
        }
        if (changed.isEmpty()) return changed;

        Set<ThresholdType> known = EnumSet.noneOf(ThresholdType.class);
        repository.findByUserIdOrderByEffectiveFromAscRecordedAtAsc(user.getId())
                .forEach(e -> known.add(e.getType()));

        LocalDate today = LocalDate.now();
        List<ThresholdHistoryEntry> toSave = new ArrayList<>();
        for (ThresholdType type : changed) {
            Integer previous = before.get(type);
            if (previous != null && !known.contains(type)) {
                toSave.add(new ThresholdHistoryEntry(user.getId(), type, previous, baselineDate(user, today),
                        ThresholdSource.BASELINE, user.getId()));
            }
            toSave.add(new ThresholdHistoryEntry(user.getId(), type, type.currentValue(user), today,
                    source, changedBy));
        }
        repository.saveAll(toSave);
        return changed;
    }

    /**
     * Records the user's current values as a baseline when they have no history yet. Used by the
     * one-off seed: returns the number of entries written (0 when history already exists).
     */
    public int seedBaseline(User user) {
        if (repository.existsByUserId(user.getId())) return 0;
        LocalDate date = baselineDate(user, LocalDate.now());
        List<ThresholdHistoryEntry> entries = ThresholdType.snapshotOf(user).entrySet().stream()
                .filter(e -> e.getValue() != null)
                .map(e -> new ThresholdHistoryEntry(user.getId(), e.getKey(), e.getValue(), date,
                        ThresholdSource.BASELINE, user.getId()))
                .toList();
        repository.saveAll(entries);
        return entries.size();
    }

    /** The user's history resolved per date (one query; reuse it for many sessions). */
    public ThresholdTimeline timeline(User user) {
        return new ThresholdTimeline(user, repository.findByUserIdOrderByEffectiveFromAscRecordedAtAsc(user.getId()));
    }

    /** The references valid on {@code date} (falls back to the current values). */
    public ThresholdSnapshot thresholdsAt(User user, LocalDate date) {
        return timeline(user).at(date);
    }

    /** The user's threshold history, oldest first. Callers must have checked access. */
    public List<ThresholdHistoryItem> getHistory(String userId) {
        return repository.findByUserIdOrderByEffectiveFromAscRecordedAtAsc(userId).stream()
                .map(ThresholdHistoryItem::from)
                .toList();
    }

    private static LocalDate baselineDate(User user, LocalDate fallback) {
        return user.getCreatedAt() != null ? user.getCreatedAt().toLocalDate() : fallback;
    }
}
