package com.koval.trainingplannerbackend.integration.sync;

import java.time.LocalDateTime;

/**
 * One connected provider a scheduled workout can be sent to, and where that workout stands there.
 *
 * @param providerId   {@code garmin}, {@code wahoo}, {@code suunto} or {@code nolio}
 * @param autoPush     true when the provider receives the calendar automatically
 * @param supported    false when the provider cannot take this workout (e.g. a swim on Wahoo)
 * @param status       the sync status of this workout on the provider, null when never sent
 * @param error        the last error, when the status is a failure
 * @param lastSyncedAt when the provider last accepted it
 */
public record WorkoutSyncTargetResponse(
        String providerId,
        boolean autoPush,
        boolean supported,
        WorkoutSyncStatus status,
        String error,
        LocalDateTime lastSyncedAt) {

    static WorkoutSyncTargetResponse of(WorkoutSyncProvider provider, boolean autoPush, boolean supported,
                                        WorkoutSyncRecord record) {
        return new WorkoutSyncTargetResponse(provider.providerId(), autoPush, supported,
                record != null ? record.getStatus() : null,
                record != null ? record.getError() : null,
                record != null ? record.getLastSyncedAt() : null);
    }
}
