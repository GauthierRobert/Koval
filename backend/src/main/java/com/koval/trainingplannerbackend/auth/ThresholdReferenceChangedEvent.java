package com.koval.trainingplannerbackend.auth;

/**
 * Published when a user's load threshold references change (FTP, functional threshold pace,
 * critical swim speed, LTHR, max or resting heart rate), after the change was appended to the
 * threshold history. Listeners backfill metrics that could not be computed (or only estimated)
 * while the reference was missing — e.g. TSS/IF on historic sessions imported before FTP was set.
 */
public record ThresholdReferenceChangedEvent(String userId) {}
