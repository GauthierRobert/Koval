package com.koval.trainingplannerbackend.auth.threshold;

/** Where a recorded threshold value came from. */
public enum ThresholdSource {
    /** Edited by the athlete (thresholds page, settings, MCP profile update). */
    ATHLETE,
    /** Set while completing onboarding. */
    ONBOARDING,
    /** Written back from a test result (club test, running analytics), possibly by a coach. */
    TEST,
    /** The value the athlete had before history was kept (one-off seed or first change). */
    BASELINE
}
