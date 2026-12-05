package com.koval.trainingplannerbackend.integration.sync;

public enum WorkoutSyncStatus {
    PENDING,
    /** The provider holds an up-to-date copy ({@code externalRef}). */
    SYNCED,
    /** The last create/update failed; retried while {@code nextRetryAt} is set. */
    FAILED,
    /** The provider-side copy was removed (workout cancelled, or deleted by the user in the provider). */
    DELETED,
    /** Removing the provider-side copy failed; retried while {@code nextRetryAt} is set. */
    DELETE_FAILED
}
