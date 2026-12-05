package com.koval.trainingplannerbackend.training.history;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

/** Spring Data repository for {@link CompletedSession} documents, including projection queries for external activity IDs. */
public interface CompletedSessionRepository extends MongoRepository<CompletedSession, String> {

    @Query(value = "{ 'userId': ?0, 'stravaActivityId': { $ne: null } }", fields = "{ 'stravaActivityId': 1 }")
    List<CompletedSession> findStravaActivityIdsByUserId(String userId);

    @Query(value = "{ 'userId': ?0, 'garminActivityId': { $ne: null } }", fields = "{ 'garminActivityId': 1 }")
    List<CompletedSession> findGarminActivityIdsByUserId(String userId);

    @Query(value = "{ 'userId': ?0, 'zwiftActivityId': { $ne: null } }", fields = "{ 'zwiftActivityId': 1 }")
    List<CompletedSession> findZwiftActivityIdsByUserId(String userId);

    @Query(value = "{ 'userId': ?0, 'nolioActivityId': { $ne: null } }", fields = "{ 'nolioActivityId': 1 }")
    List<CompletedSession> findNolioActivityIdsByUserId(String userId);

    @Query(value = "{ 'userId': ?0, 'polarActivityId': { $ne: null } }", fields = "{ 'polarActivityId': 1 }")
    List<CompletedSession> findPolarActivityIdsByUserId(String userId);

    @Query(value = "{ 'userId': ?0, 'suuntoActivityId': { $ne: null } }", fields = "{ 'suuntoActivityId': 1 }")
    List<CompletedSession> findSuuntoActivityIdsByUserId(String userId);

    @Query(value = "{ 'userId': ?0, 'corosActivityId': { $ne: null } }", fields = "{ 'corosActivityId': 1 }")
    List<CompletedSession> findCorosActivityIdsByUserId(String userId);

    Optional<CompletedSession> findByUserIdAndNolioActivityId(String userId, String nolioActivityId);

    /** Nolio v2 ids ({@code trn_...}) are global: a deletion webhook carries no user. */
    List<CompletedSession> findByNolioActivityId(String nolioActivityId);

    /** Same athlete, same finish time and duration: the signature of re-uploading one activity file. */
    boolean existsByUserIdAndCompletedAtAndTotalDurationSeconds(
            String userId, java.time.LocalDateTime completedAt, int totalDurationSeconds);

    /** Sessions the athlete classified as the race effort itself, projected to the fields needed to map a race goal to its session. */
    @Query(value = "{ 'userId': ?0, 'raceId': { $ne: null }, 'raceRole': 'RACE' }", fields = "{ '_id': 1, 'raceId': 1, 'completedAt': 1 }")
    List<CompletedSession> findRaceEffortsByUserId(String userId);

    /**
     * Sessions since {@code from}, oldest first, projected to the three fields the training-load
     * (CTL/ATL/TSB, PMC) maths reads — avoids pulling block summaries and power curves for a year
     * of history on every session write.
     */
    @Query(value = "{ 'userId': ?0, 'completedAt': { $gte: ?1 } }",
            fields = "{ 'completedAt': 1, 'tss': 1, 'sportType': 1 }",
            sort = "{ 'completedAt': 1 }")
    List<CompletedSession> findLoadInputsByUserIdSince(String userId, LocalDateTime from);

    boolean existsByStravaActivityId(String stravaActivityId);

    /** Per-user dedupe for Strava imports (served by the userId index + the unique stravaActivityId index). */
    boolean existsByUserIdAndStravaActivityId(String userId, String stravaActivityId);

    boolean existsByGarminActivityId(String garminActivityId);

    Optional<CompletedSession> findByGarminActivityId(String garminActivityId);

    boolean existsBySuuntoActivityId(String suuntoActivityId);

    boolean existsByCorosActivityId(String corosActivityId);

    List<CompletedSession> findByUserIdOrderByCompletedAtDesc(String userId);
    Page<CompletedSession> findByUserIdOrderByCompletedAtDesc(String userId, Pageable pageable);
    List<CompletedSession> findByUserIdOrderByCompletedAtAsc(String userId);
    List<CompletedSession> findByUserIdAndCompletedAtGreaterThanEqualOrderByCompletedAtAsc(
            String userId, LocalDateTime from);
    List<CompletedSession> findByUserIdAndCompletedAtBetween(
            String userId, LocalDateTime from, LocalDateTime to);
    List<CompletedSession> findByUserIdAndSportTypeAndCompletedAtBetween(
            String userId, String sportType, LocalDateTime from, LocalDateTime to);
    Optional<CompletedSession> findByIdAndUserId(String id, String userId);
    Optional<CompletedSession> findByScheduledWorkoutId(String scheduledWorkoutId);
    List<CompletedSession> findByClubSessionId(String clubSessionId);
    List<CompletedSession> findByUserIdInAndCompletedAtBetween(
            List<String> userIds, LocalDateTime from, LocalDateTime to);

    List<CompletedSession> findByUserIdAndGroupId(String userId, String groupId);

    /**
     * Sessions whose TSS is missing or only RPE-estimated — i.e. candidates for a metrics
     * recompute once the user's threshold references (FTP/FTPace/CSS) become available.
     */
    @Query("{ 'userId': ?0, $or: [ { 'tss': null }, { 'tssFromRpe': true } ] }")
    List<CompletedSession> findMetricsBackfillCandidatesByUserId(String userId);

    /**
     * Sessions with a GridFS FIT pointer but no GCS object yet — i.e. waiting to
     * be backfilled into Cloud Storage. Used by the one-shot migration runner.
     */
    @Query(value = "{ 'fitFileId': { $ne: null }, $or: [ { 'fitGcsObject': null }, { 'fitGcsObject': { $exists: false } } ] }",
            fields = "{ '_id': 1, 'userId': 1, 'fitFileId': 1, 'fitGcsObject': 1 }")
    Page<CompletedSession> findFitMigrationCandidates(Pageable pageable);
}
