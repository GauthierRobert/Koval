package com.koval.trainingplannerbackend.training.analytics;

/**
 * Training intensity distribution models (Treff et al., 2019), from the share of time in the
 * three zones: Z1 below the first threshold, Z2 between the thresholds, Z3 above the second.
 */
public enum IntensityModel {
    /** Z1 > Z3 > Z2 and a polarization index above 2. */
    POLARIZED,
    /** Z1 > Z2 > Z3. */
    PYRAMIDAL,
    /** Z2 is the largest share. */
    THRESHOLD,
    /** Z3 is the largest share. */
    HIGH_INTENSITY
}
