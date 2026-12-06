package com.koval.trainingplannerbackend.auth.threshold;

import com.koval.trainingplannerbackend.auth.User;

import java.util.EnumMap;
import java.util.Map;
import java.util.function.Function;

/**
 * Threshold reference values whose history is kept ({@link ThresholdHistoryEntry}). Session load
 * (TSS/IF) is computed against the value that was valid on the session date.
 */
public enum ThresholdType {
    /** Functional threshold power, watts. */
    FTP(User::getFtp),
    /** Running functional threshold pace, seconds per km. */
    THRESHOLD_PACE(User::getFunctionalThresholdPace),
    /** Critical swim speed, seconds per 100 m. */
    CSS(User::getCriticalSwimSpeed),
    /** Lactate threshold heart rate, bpm. */
    LTHR(User::getLthr),
    /** Maximum heart rate, bpm. */
    MAX_HR(User::getMaxHr),
    /** Resting heart rate, bpm. */
    RESTING_HR(User::getRestingHr),
    /** Body weight, kg. */
    WEIGHT_KG(User::getWeightKg);

    private final Function<User, Integer> reader;

    ThresholdType(Function<User, Integer> reader) {
        this.reader = reader;
    }

    /** The user's current value for this threshold, or {@code null} when unset. */
    public Integer currentValue(User user) {
        return user == null ? null : reader.apply(user);
    }

    /** The current value of every threshold (null values kept, so "cleared" is comparable). */
    public static Map<ThresholdType, Integer> snapshotOf(User user) {
        Map<ThresholdType, Integer> values = new EnumMap<>(ThresholdType.class);
        for (ThresholdType type : values()) values.put(type, type.currentValue(user));
        return values;
    }
}
