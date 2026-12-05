package com.koval.trainingplannerbackend.training.notation;

import com.koval.trainingplannerbackend.auth.User;

/**
 * The athlete reference values used to turn absolute targets (watts, run pace, swim pace) into the
 * % of threshold the workout model stores. A null value means the athlete has not set it.
 *
 * @param ftp                    functional threshold power, watts
 * @param thresholdPaceSecPerKm  running threshold pace, seconds per km
 * @param cssSecPer100m          critical swim speed, seconds per 100 m
 */
public record NotationThresholds(Integer ftp, Integer thresholdPaceSecPerKm, Integer cssSecPer100m) {

    public static final NotationThresholds NONE = new NotationThresholds(null, null, null);

    public static NotationThresholds from(User user) {
        if (user == null) return NONE;
        return new NotationThresholds(user.getFtp(), user.getFunctionalThresholdPace(), user.getCriticalSwimSpeed());
    }

    int wattsToPercent(double watts, int position) {
        if (ftp == null || ftp <= 0) {
            throw new WorkoutNotationException("Set your FTP in your profile to use watt targets", position);
        }
        return (int) Math.round(watts * 100.0 / ftp);
    }

    /** Pace is a speed target: going faster than threshold is above 100 %. */
    int runPaceToPercent(int secPerKm, int position) {
        if (thresholdPaceSecPerKm == null || thresholdPaceSecPerKm <= 0) {
            throw new WorkoutNotationException("Set your threshold pace in your profile to use /km paces", position);
        }
        return (int) Math.round(thresholdPaceSecPerKm * 100.0 / secPerKm);
    }

    int swimPaceToPercent(int secPer100m, int position) {
        if (cssSecPer100m == null || cssSecPer100m <= 0) {
            throw new WorkoutNotationException("Set your CSS in your profile to use /100m paces", position);
        }
        return (int) Math.round(cssSecPer100m * 100.0 / secPer100m);
    }
}
