package com.koval.trainingplannerbackend.training.zone;

/** The physiological reference metric used to define training zones (e.g. FTP, threshold pace, CSS). */
public enum ZoneReferenceType {
    FTP,
    VO2MAX_POWER,
    THRESHOLD_PACE,
    VO2MAX_PACE,
    CSS,
    PACE_5K,
    PACE_10K,
    PACE_HALF_MARATHON,
    PACE_MARATHON,
    /** Lactate threshold heart rate (bpm); zones in % of LTHR. */
    THRESHOLD_HR,
    /** Maximum heart rate (bpm); zones in % of max HR. */
    MAX_HR,
    CUSTOM;

    /**
     * True for references expressed as a time per distance (sec/km, sec/100m). Their zones are
     * bounded in % of the reference <em>speed</em> (higher % = faster), so a raw pace is converted
     * with {@code reference / value}, not {@code value / reference}.
     */
    public boolean isPace() {
        return switch (this) {
            case THRESHOLD_PACE, VO2MAX_PACE, CSS, PACE_5K, PACE_10K, PACE_HALF_MARATHON, PACE_MARATHON -> true;
            case FTP, VO2MAX_POWER, THRESHOLD_HR, MAX_HR, CUSTOM -> false;
        };
    }

    /** True for heart-rate references (zones in % of a bpm value). */
    public boolean isHeartRate() {
        return this == THRESHOLD_HR || this == MAX_HR;
    }
}
