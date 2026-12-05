package com.koval.trainingplannerbackend.integration.sync;

import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface WorkoutSyncRecordRepository extends MongoRepository<WorkoutSyncRecord, String> {

    Optional<WorkoutSyncRecord> findByAthleteIdAndSourceTypeAndSourceIdAndProviderId(
            String athleteId, WorkoutSyncSourceType sourceType, String sourceId, String providerId);

    List<WorkoutSyncRecord> findByAthleteIdAndSourceTypeAndSourceId(
            String athleteId, WorkoutSyncSourceType sourceType, String sourceId);

    List<WorkoutSyncRecord> findBySourceTypeAndSourceId(
            WorkoutSyncSourceType sourceType, String sourceId);

    void deleteByAthleteIdAndSourceTypeAndSourceId(
            String athleteId, WorkoutSyncSourceType sourceType, String sourceId);

    /** FAILED records whose retry is due, oldest first. */
    List<WorkoutSyncRecord> findByStatusAndNextRetryAtLessThanEqualOrderByNextRetryAtAsc(
            WorkoutSyncStatus status, LocalDateTime now, Pageable page);

    /** The record that owns a provider-side id (used to recognise webhook echoes of our own pushes). */
    Optional<WorkoutSyncRecord> findFirstByProviderIdAndExternalRef(String providerId, String externalRef);

    List<WorkoutSyncRecord> findByAthleteIdAndProviderId(String athleteId, String providerId);
}
