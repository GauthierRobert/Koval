package com.koval.trainingplannerbackend.training.history;

/**
 * How a session's TSS/IF was computed, in order of precedence: power or pace against the athlete's
 * threshold, then heart rate (hrTSS from LTHR, else Banister TRIMP from max/resting HR), then RPE.
 */
public enum TssSource {
    /** NP (or average power) / FTP. */
    POWER,
    /** Normalized (or average) speed against threshold pace (running) or CSS (swimming). */
    PACE,
    /** Average heart rate / LTHR (hrTSS). */
    HEART_RATE,
    /** Banister TRIMP from max and resting heart rate, scaled to TSS. */
    TRIMP,
    /** Perceived exertion (Coggan/Allen RPE → IF table). */
    RPE;

    /** True when a later threshold change may yield a better estimate (backfill candidate). */
    public boolean isFallback() {
        return this != POWER && this != PACE;
    }
}
