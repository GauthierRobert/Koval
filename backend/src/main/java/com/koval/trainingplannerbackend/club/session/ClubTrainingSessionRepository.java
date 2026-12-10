package com.koval.trainingplannerbackend.club.session;

import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface ClubTrainingSessionRepository extends MongoRepository<ClubTrainingSession, String> {

    /**
     * Read-only list projection: leaves the raw GPX upload and its route points in the database
     * (served by the GPX download and route endpoints; {@code gpxFileName} tells a route exists).
     * Sessions loaded this way must never be saved back — use {@code findById} or the
     * recurring-template finders before mutating.
     */
    String WITHOUT_GPX = "{ 'gpxData': 0, 'routeCoordinates': 0 }";

    /** Just the fields a feed event copies from its session (no GPX, route or participants). Read-only. */
    @Query(value = "{ '_id': ?0 }", fields = "{ 'clubId': 1, 'title': 1, 'sport': 1, 'scheduledAt': 1 }")
    Optional<ClubTrainingSession> findHeaderById(String id);

    List<ClubTrainingSession> findByRecurringTemplateId(String recurringTemplateId);
    List<ClubTrainingSession> findByRecurringTemplateIdAndScheduledAtBetween(String recurringTemplateId, LocalDateTime start, LocalDateTime end);
    @Query(fields = WITHOUT_GPX)
    List<ClubTrainingSession> findByClubIdAndScheduledAtBetween(String clubId, LocalDateTime start, LocalDateTime end);
    @Query(fields = WITHOUT_GPX)
    List<ClubTrainingSession> findByClubIdInAndScheduledAtBetween(List<String> clubIds, LocalDateTime start, LocalDateTime end);

    /**
     * Sessions of {@code clubIds} in the range that {@code participantId} joined, projected to what an
     * athlete calendar entry shows (no GPX, route, participant or waiting lists). Read-only.
     */
    @Query(value = "{ 'clubId': { $in: ?0 }, 'participantIds': ?1, 'scheduledAt': { $gt: ?2, $lt: ?3 } }",
            fields = "{ 'clubId': 1, 'clubGroupId': 1, 'linkedTrainingId': 1, 'title': 1, 'description': 1,"
                    + " 'sport': 1, 'scheduledAt': 1, 'durationMinutes': 1, 'responsibleCoachId': 1, 'createdAt': 1 }")
    List<ClubTrainingSession> findCalendarEntriesForParticipant(
            List<String> clubIds, String participantId, LocalDateTime start, LocalDateTime end);
    @Query(fields = WITHOUT_GPX)
    List<ClubTrainingSession> findByResponsibleCoachIdAndLinkedTrainingIdIsNullAndScheduledAtBetween(
            String responsibleCoachId, LocalDateTime from, LocalDateTime to);
    List<ClubTrainingSession> findByRecurringTemplateIdAndScheduledAtAfter(String recurringTemplateId, LocalDateTime after);
    /** Deletes, in one query, the sessions {@link #findByRecurringTemplateIdAndScheduledAtAfter} returns; the deleted count. */
    long deleteByRecurringTemplateIdAndScheduledAtAfter(String recurringTemplateId, LocalDateTime after);

    /**
     * Non-cancelled sessions of {@code clubIds} the user takes part in that carry a linked training,
     * either the legacy club-level {@code linkedTrainingId} or at least one per-group
     * {@code linkedTrainings} entry. Without GPX, route or waiting list. Read-only.
     */
    @Query(value = "{ 'participantIds': ?0, 'clubId': { $in: ?1 }, 'cancelled': { $ne: true }, $or: ["
            + "{ 'linkedTrainingId': { $nin: [null, ''] } }, { 'linkedTrainings.0': { $exists: true } } ] }",
            fields = "{ 'gpxData': 0, 'routeCoordinates': 0, 'waitingList': 0 }")
    List<ClubTrainingSession> findLinkedSessionsForParticipant(String userId, Collection<String> clubIds);

    /**
     * Non-cancelled sessions the user takes part in where {@code trainingId} is linked, at club
     * level or for any club group.
     */
    @Query(value = "{ 'participantIds': ?0, 'cancelled': { $ne: true }, $or: ["
            + "{ 'linkedTrainingId': ?1 }, { 'linkedTrainings.trainingId': ?1 } ] }",
            fields = "{ 'clubId': 1 }")
    List<ClubTrainingSession> findParticipantSessionsLinkingTraining(String userId, String trainingId);

    @Query(fields = WITHOUT_GPX)
    List<ClubTrainingSession> findByClubIdAndCategoryAndScheduledAtBetween(
            String clubId, SessionCategory category, LocalDateTime start, LocalDateTime end);
}
