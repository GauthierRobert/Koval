package com.koval.trainingplannerbackend.training.running;

/**
 * Raw per-record streams of a run, as read from its FIT file. Arrays are aligned by index.
 *
 * @param timestamps FIT timestamps in seconds
 * @param distance   cumulative distance in meters, {@code NaN} when the record has none
 * @param speed      speed in m/s, {@code NaN} when the record has none
 * @param heartRate  heart rate in bpm, 0 when the record has none
 * @param altitude   altitude in meters, {@code NaN} when the record has none
 */
public record RunSamples(long[] timestamps, double[] distance, double[] speed, int[] heartRate,
                         double[] altitude) {

    static RunSamples empty() {
        return new RunSamples(new long[0], new double[0], new double[0], new int[0], new double[0]);
    }

    public int size() {
        return timestamps.length;
    }
}
