package com.koval.trainingplannerbackend.integration.sync;

import com.koval.trainingplannerbackend.auth.User;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Optional;

/**
 * Runs one provider call for one (athlete, source workout) pair and records the outcome on its
 * {@link WorkoutSyncRecord}. Shared by the event dispatcher, the retry job and the backfill.
 *
 * <ul>
 *   <li><b>Create or update</b> is decided from the record, not from the event: a record holding a
 *       provider id is updated, anything else is created. A "created" event for a workout that was
 *       already pushed therefore never makes a duplicate.</li>
 *   <li><b>Sent only when it changed</b>: when the provider gives a
 *       {@linkplain WorkoutSyncProvider#fingerprint fingerprint} and it matches the one stored at the
 *       last success, the copy already on the provider is left alone (unless {@code force}).</li>
 *   <li><b>Serialised per workout</b>: calls for the same source are taken one at a time (striped
 *       locks), so a create and an update fired a few milliseconds apart cannot both create.</li>
 *   <li><b>Retried</b>: a failure is stored with its message and a {@code nextRetryAt} with
 *       exponential back-off (5 min, 10, 20, 40, 80); after {@value #MAX_ATTEMPTS} attempts, or once
 *       the workout's date has passed, it stays FAILED for good.</li>
 * </ul>
 */
@Component
public class WorkoutSyncExecutor {

    private static final Logger log = LoggerFactory.getLogger(WorkoutSyncExecutor.class);

    static final int MAX_ATTEMPTS = 6;
    private static final Duration FIRST_RETRY_DELAY = Duration.ofMinutes(5);
    private static final int LOCK_STRIPES = 64;

    private final WorkoutSyncRecordRepository recordRepository;
    private final Object[] locks = new Object[LOCK_STRIPES];

    public WorkoutSyncExecutor(WorkoutSyncRecordRepository recordRepository) {
        this.recordRepository = recordRepository;
        for (int i = 0; i < LOCK_STRIPES; i++) locks[i] = new Object();
    }

    /** Creates the workout on the provider, or updates the copy pushed earlier. Null when the provider skips it. */
    public WorkoutSyncRecord upsert(WorkoutSyncProvider provider, User athlete, WorkoutSyncPayload payload) {
        return upsert(provider, athlete, payload, false);
    }

    /**
     * Same as {@link #upsert(WorkoutSyncProvider, User, WorkoutSyncPayload)}; with {@code force} the
     * workout is sent even when the provider already holds an identical copy (the athlete asked
     * for it, for instance after deleting it in the provider's app).
     */
    public WorkoutSyncRecord upsert(WorkoutSyncProvider provider, User athlete, WorkoutSyncPayload payload,
                                    boolean force) {
        if (!provider.handles(payload)) return null;
        synchronized (lockFor(payload.athleteId(), payload.sourceType(), payload.sourceId())) {
            WorkoutSyncRecord record = recordRepository
                    .findByAthleteIdAndSourceTypeAndSourceIdAndProviderId(payload.athleteId(),
                            payload.sourceType(), payload.sourceId(), provider.providerId())
                    .orElseGet(() -> new WorkoutSyncRecord(payload.athleteId(), payload.sourceType(),
                            payload.sourceId(), provider.providerId()));
            boolean pushedBefore = record.getExternalRef() != null && record.getStatus() != WorkoutSyncStatus.DELETED;
            String fingerprint = provider.fingerprint(payload);
            if (!force && pushedBefore && record.getStatus() == WorkoutSyncStatus.SYNCED
                    && fingerprint != null && fingerprint.equals(record.getContentHash())) {
                return record;
            }
            try {
                Optional<String> externalRef = pushedBefore
                        ? provider.update(athlete, payload, record.getExternalRef())
                        : provider.push(athlete, payload);
                if (externalRef.isPresent()) {
                    markSynced(record, externalRef.get());
                    record.setContentHash(fingerprint);
                } else {
                    markFailed(record, WorkoutSyncStatus.FAILED, "Provider returned no workout id", payload.scheduledDate());
                }
            } catch (RuntimeException e) {
                log.warn("Provider {} failed to sync {}/{} for athlete {}: {}", provider.providerId(),
                        payload.sourceType(), payload.sourceId(), payload.athleteId(), e.getMessage());
                markFailed(record, WorkoutSyncStatus.FAILED, e.getMessage(), payload.scheduledDate());
            }
            return recordRepository.save(record);
        }
    }

    /** Removes the provider-side copy of a cancelled workout. A failed delete is retried. */
    public void delete(WorkoutSyncProvider provider, User athlete, WorkoutSyncRecord record) {
        synchronized (lockFor(record.getAthleteId(), record.getSourceType(), record.getSourceId())) {
            if (record.getExternalRef() == null) {
                recordRepository.delete(record);
                return;
            }
            // The source may be gone: providers only need the coordinates and the external id.
            WorkoutSyncPayload stub = new WorkoutSyncPayload(record.getAthleteId(), record.getSourceType(),
                    record.getSourceId(), null, null, null, null);
            try {
                provider.delete(athlete, stub, record.getExternalRef());
                record.setStatus(WorkoutSyncStatus.DELETED);
                record.setExternalRef(null);
                record.setContentHash(null);
                record.setError(null);
                record.setAttempts(0);
                record.setNextRetryAt(null);
                record.setLastSyncedAt(LocalDateTime.now());
            } catch (RuntimeException e) {
                log.warn("Provider {} failed to delete {}/{}: {}", provider.providerId(),
                        record.getSourceType(), record.getSourceId(), e.getMessage());
                markFailed(record, WorkoutSyncStatus.DELETE_FAILED, e.getMessage(), null);
            }
            recordRepository.save(record);
        }
    }

    /** Stops retrying a record whose workout can no longer be synced (provider off, date passed). */
    public void giveUp(WorkoutSyncRecord record, String reason) {
        record.setNextRetryAt(null);
        if (reason != null) record.setError(truncate(reason));
        recordRepository.save(record);
    }

    private static void markSynced(WorkoutSyncRecord record, String externalRef) {
        record.setExternalRef(externalRef);
        record.setStatus(WorkoutSyncStatus.SYNCED);
        record.setError(null);
        record.setAttempts(0);
        record.setNextRetryAt(null);
        record.setLastSyncedAt(LocalDateTime.now());
    }

    private static void markFailed(WorkoutSyncRecord record, WorkoutSyncStatus status, String error,
                                   LocalDate scheduledDate) {
        int attempts = record.getAttempts() + 1;
        record.setStatus(status);
        record.setError(truncate(error));
        record.setAttempts(attempts);
        boolean datePassed = scheduledDate != null && scheduledDate.isBefore(LocalDate.now());
        record.setNextRetryAt(attempts >= MAX_ATTEMPTS || datePassed ? null : LocalDateTime.now().plus(retryDelay(attempts)));
    }

    /** 5 min after the first failure, then doubling. */
    static Duration retryDelay(int attempts) {
        return FIRST_RETRY_DELAY.multipliedBy(1L << Math.min(Math.max(attempts - 1, 0), 10));
    }

    private Object lockFor(String athleteId, WorkoutSyncSourceType type, String sourceId) {
        int hash = (athleteId + "|" + type + "|" + sourceId).hashCode();
        return locks[Math.floorMod(hash, LOCK_STRIPES)];
    }

    private static String truncate(String message) {
        if (message == null) return null;
        return message.length() > 500 ? message.substring(0, 500) : message;
    }
}
