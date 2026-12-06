package com.koval.trainingplannerbackend.auth.threshold;

import com.koval.trainingplannerbackend.auth.User;

/**
 * The threshold references session load is computed against, as they were on a given date.
 *
 * @param ftp           watts
 * @param thresholdPace running threshold pace, seconds per km
 * @param css           critical swim speed, seconds per 100 m
 * @param lthr          lactate threshold heart rate, bpm
 * @param maxHr         maximum heart rate, bpm
 * @param restingHr     resting heart rate, bpm
 */
public record ThresholdSnapshot(Integer ftp, Integer thresholdPace, Integer css,
                                Integer lthr, Integer maxHr, Integer restingHr) {

    /** The user's current values. */
    public static ThresholdSnapshot of(User user) {
        return new ThresholdSnapshot(user.getFtp(), user.getFunctionalThresholdPace(),
                user.getCriticalSwimSpeed(), user.getLthr(), user.getMaxHr(), user.getRestingHr());
    }
}
