package com.koval.trainingplannerbackend.integration.activity;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.koval.trainingplannerbackend.training.history.CompletedSession;

import java.util.List;

/**
 * Outcome of a manual history import from a connected app. {@code skippedDuplicates} counts
 * activities already in the history, including ones merged into a session another app imported.
 * {@code importedSessions} is only returned by providers whose client shows them (Strava).
 */
public record SyncResult(
        int totalFetched,
        int newlyImported,
        int skippedDuplicates,
        int skippedErrors,
        @JsonInclude(JsonInclude.Include.NON_NULL) List<CompletedSession> importedSessions) {

    public SyncResult(int totalFetched, int newlyImported, int skippedDuplicates, int skippedErrors) {
        this(totalFetched, newlyImported, skippedDuplicates, skippedErrors, null);
    }
}
