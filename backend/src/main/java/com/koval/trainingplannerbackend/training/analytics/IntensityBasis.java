package com.koval.trainingplannerbackend.training.analytics;

/** What the three intensity zones are measured on. */
public enum IntensityBasis {
    /** Ride power against the FTP valid on the session date (rides only). */
    POWER,
    /** Heart rate against the LTHR valid on the session date (rides and runs). */
    HEART_RATE
}
