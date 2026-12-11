package com.koval.trainingplannerbackend.integration.sync;

import lombok.Getter;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.LocalDateTime;

/**
 * Tracks the outbound sync of one (athlete, source workout, provider) triple to an external
 * calendar / training-plan service (Polar Flow, Garmin Connect, ...).
 *
 * <p>The {@code sourceType} discriminates between a personal {@code SCHEDULED_WORKOUT}
 * (created via {@code ScheduleService}/{@code CoachService}) and a {@code CLUB_SESSION} the
 * athlete joined. In both cases we keep the provider-side external id so reschedules and
 * cancellations can call update/delete instead of creating duplicates.
 */
@Getter
@Setter
@Document(collection = "workout_sync_records")
@CompoundIndexes({
        @CompoundIndex(name = "sync_lookup_idx",
                def = "{'athleteId': 1, 'sourceType': 1, 'sourceId': 1, 'providerId': 1}",
                unique = true),
        // Webhook echo lookup: findFirstByProviderIdAndExternalRef.
        @CompoundIndex(name = "provider_external_ref_idx", def = "{'providerId': 1, 'externalRef': 1}")
})
public class WorkoutSyncRecord {

    @Id
    private String id;

    @Indexed
    private String athleteId;

    private WorkoutSyncSourceType sourceType;
    private String sourceId;
    private String providerId;

    private String externalRef;
    /** {@link WorkoutSyncProvider#fingerprint} of the copy the provider holds; null when unknown. */
    private String contentHash;
    private WorkoutSyncStatus status = WorkoutSyncStatus.PENDING;
    private String error;
    /** Consecutive failed attempts since the last success; reset to 0 when a sync succeeds. */
    private int attempts;
    /** When the retry job should try a FAILED record again; null when no retry is planned. */
    @Indexed(sparse = true)
    private LocalDateTime nextRetryAt;
    private LocalDateTime lastSyncedAt;
    private LocalDateTime createdAt = LocalDateTime.now();

    public WorkoutSyncRecord() {}

    public WorkoutSyncRecord(String athleteId, WorkoutSyncSourceType sourceType,
                             String sourceId, String providerId) {
        this.athleteId = athleteId;
        this.sourceType = sourceType;
        this.sourceId = sourceId;
        this.providerId = providerId;
    }
}
