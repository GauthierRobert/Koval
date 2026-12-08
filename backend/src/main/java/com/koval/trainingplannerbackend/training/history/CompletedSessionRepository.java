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

    /**
     * Cycling sessions (a missing sport counts as cycling, for legacy rows) in {@code [from, to)},
     * projected to what the power-curve and power-record maths read: no block summaries, no run
     * profile. Served by the {@code userId_completedAt_idx} index.
     */
    @Query(value = "{ 'userId': ?0, 'completedAt': { $gte: ?1, $lt: ?2 }, 'sportType': { $in: [null, 'CYCLING', 'cycling', 'Cycling'] } }",
            fields = "{ 'title': 1, 'completedAt': 1, 'sportType': 1, 'powerCurve': 1, 'fitFileId': 1, 'fitGcsObject': 1 }")
    List<CompletedSession> findPowerCurveInputs(String userId, LocalDateTime from, LocalDateTime to);

    /**
     * Sessions in {@code [from, to)}, oldest first, with everything cross-session analytics reads
     * (metrics, stored profiles, FIT pointers) but without the block summaries.
     */
    @Query(value = "{ 'userId': ?0, 'completedAt': { $gte: ?1, $lt: ?2 } }",
            fields = "{ 'blockSummaries': 0, 'alignmentScore': 0 }",
            sort = "{ 'completedAt': 1 }")
    List<CompletedSession> findAnalyticsInputs(String userId, LocalDateTime from, LocalDateTime to);

    /**
     * {@link #findAnalyticsInputs} restricted to rides: a missing sport or {@code cycling} in any
     * letter case, as {@code RideProfileService.isCycling} reads it.
     */
    @Query(value = "{ 'userId': ?0, 'completedAt': { $gte: ?1, $lt: ?2 },"
            + " $or: [ { 'sportType': null }, { 'sportType': { $regex: '^cycling$', $options: 'i' } } ] }",
            fields = "{ 'blockSummaries': 0, 'alignmentScore': 0 }",
            sort = "{ 'completedAt': 1 }")
    List<CompletedSession> findCyclingAnalyticsInputs(String userId, LocalDateTime from, LocalDateTime to);

    /** Sessions in {@code [from, to)} projected to the fields the volume aggregation reads. */
    @Query(value = "{ 'userId': ?0, 'completedAt': { $gte: ?1, $lt: ?2 } }",
            fields = "{ 'completedAt': 1, 'tss': 1, 'sportType': 1, 'movingTimeSeconds': 1, 'totalDurationSeconds': 1, 'totalDistance': 1, 'blockSummaries': 1 }")
    List<CompletedSession> findVolumeInputs(String userId, LocalDateTime from, LocalDateTime to);

    /** The user's sessions oldest first, projected to {@code completedAt}; page with size 1 for the earliest one. */
    @Query(value = "{ 'userId': ?0, 'completedAt': { $ne: null } }",
            fields = "{ 'completedAt': 1 }",
            sort = "{ 'completedAt': 1 }")
    List<CompletedSession> findCompletedAtAscending(String userId, Pageable pageable);

    /**
     * Same-sport sessions in {@code [from, to)}, most recent first, projected to the fields
     * {@code SessionSimilarityScorer} reads. Served by the {@code userId_sport_completedAt_idx} index.
     */
    @Query(value = "{ 'userId': ?0, 'sportType': ?1, 'completedAt': { $gte: ?2, $lt: ?3 } }",
            fields = "{ 'title': 1, 'sportType': 1, 'completedAt': 1, 'totalDurationSeconds': 1, 'tss': 1, 'intensityFactor': 1, 'normalizedPower': 1, 'avgPower': 1, 'totalDistance': 1, 'blockSummaries': 1 }",
            sort = "{ 'completedAt': -1 }")
    List<CompletedSession> findSimilarityCandidates(String userId, String sportType,
                                                    LocalDateTime from, LocalDateTime to, Pageable pageable);

    boolean existsByStravaActivityId(String stravaActivityId);

    /** Whether the session exists and was created from planned data ({@code syntheticCompletion} true). */
    boolean existsByIdAndSyntheticCompletionTrue(String id);

    /** Per-user dedupe for Strava imports (served by the userId index + the unique stravaActivityId index). */
    boolean existsByUserIdAndStravaActivityId(String userId, String stravaActivityId);

    Optional<CompletedSession> findByUserIdAndStravaActivityId(String userId, String stravaActivityId);

    boolean existsByGarminActivityId(String garminActivityId);

    Optional<CompletedSession> findByGarminActivityId(String garminActivityId);

    boolean existsBySuuntoActivityId(String suuntoActivityId);

    boolean existsByCorosActivityId(String corosActivityId);

    boolean existsByWahooActivityId(String wahooActivityId);

    List<CompletedSession> findByUserIdOrderByCompletedAtDesc(String userId);
    Page<CompletedSession> findByUserIdOrderByCompletedAtDesc(String userId, Pageable pageable);

    /**
     * {@link #findByUserIdOrderByCompletedAtDesc(String, Pageable)} without the {@code @JsonIgnore}
     * ride/run profiles, for list endpoints. Projected: never save the results.
     */
    @Query(value = "{ 'userId': ?0 }",
            fields = "{ 'rideProfile': 0, 'runProfile': 0 }",
            sort = "{ 'completedAt': -1 }")
    Page<CompletedSession> findListPageByUserId(String userId, Pageable pageable);

    /**
     * Sessions in the exclusive range {@code (from, to)} (the semantics of the derived
     * {@code CompletedAtBetween}) without the {@code @JsonIgnore} ride/run profiles, for list
     * endpoints. Projected: never save the results.
     */
    @Query(value = "{ 'userId': ?0, 'completedAt': { $gt: ?1, $lt: ?2 } }",
            fields = "{ 'rideProfile': 0, 'runProfile': 0 }")
    List<CompletedSession> findListByUserIdAndCompletedAtBetween(String userId, LocalDateTime from, LocalDateTime to);

    /**
     * Sessions of one sport in the exclusive range {@code (from, to)}, oldest first, projected to
     * what the run analytics and the run-profile computation read. Never save the results.
     */
    @Query(value = "{ 'userId': ?0, 'sportType': ?1, 'completedAt': { $gt: ?2, $lt: ?3 } }",
            fields = "{ 'title': 1, 'completedAt': 1, 'sportType': 1, 'totalDistance': 1, 'runProfile': 1, 'fitFileId': 1, 'fitGcsObject': 1 }",
            sort = "{ 'completedAt': 1 }")
    List<CompletedSession> findRunProfileInputs(String userId, String sportType, LocalDateTime from, LocalDateTime to);

    /**
     * Rated sessions in the exclusive range {@code (from, to)}, oldest first, projected to the
     * alignment-history fields. Never save the results.
     */
    @Query(value = "{ 'userId': ?0, 'completedAt': { $gt: ?1, $lt: ?2 }, 'alignmentScore': { $ne: null } }",
            fields = "{ 'title': 1, 'completedAt': 1, 'sportType': 1, 'alignmentScore': 1 }",
            sort = "{ 'completedAt': 1 }")
    List<CompletedSession> findAlignmentHistory(String userId, LocalDateTime from, LocalDateTime to);

    /**
     * Sessions in the exclusive range {@code (from, to)} projected to what the training
     * effectiveness report and its workout-family classifier read. Never save the results.
     */
    @Query(value = "{ 'userId': ?0, 'completedAt': { $gt: ?1, $lt: ?2 } }",
            fields = "{ 'blockSummaries': 1, 'intensityFactor': 1, 'avgPower': 1, 'totalDurationSeconds': 1, 'tss': 1, 'rpe': 1, 'alignmentScore': 1 }")
    List<CompletedSession> findEffectivenessInputs(String userId, LocalDateTime from, LocalDateTime to);

    /** {@link #findLoadInputsByUserIdSince} bounded above: completed in {@code [from, to)}. */
    @Query(value = "{ 'userId': ?0, 'completedAt': { $gte: ?1, $lt: ?2 } }",
            fields = "{ 'completedAt': 1, 'tss': 1, 'sportType': 1 }",
            sort = "{ 'completedAt': 1 }")
    List<CompletedSession> findLoadInputsByUserIdBetween(String userId, LocalDateTime from, LocalDateTime to);

    /** Only the owner of a session, for access checks. Never save the result. */
    @Query(value = "{ '_id': ?0 }", fields = "{ 'userId': 1 }")
    Optional<CompletedSession> findOwnerById(String id);

    /** The owner and FIT pointers of a session, for FIT downloads. Never save the result. */
    @Query(value = "{ '_id': ?0 }", fields = "{ 'userId': 1, 'fitFileId': 1, 'fitGcsObject': 1 }")
    Optional<CompletedSession> findFitPointersById(String id);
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
     * Sessions whose TSS is missing or only estimated from heart rate / TRIMP / RPE — i.e.
     * candidates for a metrics recompute once the user's threshold references (FTP/FTPace/CSS,
     * LTHR, max/resting HR) become available or change.
     */
    @Query("{ 'userId': ?0, $or: [ { 'tss': null }, { 'tssFromRpe': true },"
            + " { 'tssSource': { $in: ['HEART_RATE', 'TRIMP', 'RPE'] } } ] }")
    List<CompletedSession> findMetricsBackfillCandidatesByUserId(String userId);

    /**
     * {@link #findMetricsBackfillCandidatesByUserId} projected to what the session-load
     * recompute reads and writes. Never save the results: write the changed fields with a $set.
     */
    @Query(value = "{ 'userId': ?0, $or: [ { 'tss': null }, { 'tssFromRpe': true },"
            + " { 'tssSource': { $in: ['HEART_RATE', 'TRIMP', 'RPE'] } } ] }",
            fields = "{ 'completedAt': 1, 'sportType': 1, 'totalDurationSeconds': 1, 'movingTimeSeconds': 1,"
                    + " 'tss': 1, 'intensityFactor': 1, 'tssFromRpe': 1, 'tssSource': 1, 'normalizedPower': 1,"
                    + " 'avgPower': 1, 'normalizedSpeed': 1, 'avgSpeed': 1, 'avgHR': 1, 'rpe': 1 }")
    List<CompletedSession> findMetricsBackfillInputsByUserId(String userId);

    /**
     * Sessions with a GridFS FIT pointer but no GCS object yet — i.e. waiting to
     * be backfilled into Cloud Storage. Used by the one-shot migration runner. Returns a
     * list (not a page) so each batch costs no count query. Projected: never save the results.
     */
    @Query(value = "{ 'fitFileId': { $ne: null }, $or: [ { 'fitGcsObject': null }, { 'fitGcsObject': { $exists: false } } ] }",
            fields = "{ '_id': 1, 'userId': 1, 'fitFileId': 1, 'fitGcsObject': 1 }")
    List<CompletedSession> findFitMigrationCandidates(Pageable pageable);

    /**
     * The user's sessions, most recent first, projected to the fields {@code SessionSummary}
     * (MCP) reads. Returns a list, so no count query runs for the page.
     */
    @Query(value = "{ 'userId': ?0 }",
            fields = SESSION_SUMMARY_FIELDS,
            sort = "{ 'completedAt': -1 }")
    List<CompletedSession> findSessionSummariesByUserIdOrderByCompletedAtDesc(String userId, Pageable pageable);

    /**
     * Sessions with {@code from < completedAt < to} (exclusive, like the derived
     * {@code findByUserIdAndCompletedAtBetween}), projected to the fields {@code SessionSummary} reads.
     */
    @Query(value = "{ 'userId': ?0, 'completedAt': { $gt: ?1, $lt: ?2 } }",
            fields = SESSION_SUMMARY_FIELDS)
    List<CompletedSession> findSessionSummariesByUserIdAndCompletedAtBetween(
            String userId, LocalDateTime from, LocalDateTime to);

    /** Fields read by the MCP {@code SessionSummary}; {@code _id} is always returned. */
    String SESSION_SUMMARY_FIELDS = "{ 'title': 1, 'sportType': 1, 'completedAt': 1, 'totalDurationSeconds': 1, "
            + "'avgPower': 1, 'avgHR': 1, 'tss': 1, 'intensityFactor': 1, 'alignmentScore': 1 }";
}
