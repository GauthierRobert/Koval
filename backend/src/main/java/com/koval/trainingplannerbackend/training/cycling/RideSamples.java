package com.koval.trainingplannerbackend.training.cycling;

/**
 * Raw per-record streams of a ride, as read from its FIT file. Arrays are aligned by index.
 *
 * @param timestamps FIT timestamps in seconds
 * @param power      power in watts, -1 when the record has none
 * @param heartRate  heart rate in bpm, 0 when the record has none
 */
public record RideSamples(long[] timestamps, int[] power, int[] heartRate) {

    static RideSamples empty() {
        return new RideSamples(new long[0], new int[0], new int[0]);
    }

    public int size() {
        return timestamps.length;
    }
}
