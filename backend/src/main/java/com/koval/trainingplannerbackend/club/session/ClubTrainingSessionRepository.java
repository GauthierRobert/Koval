package com.koval.trainingplannerbackend.club.session;

import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;

import java.time.LocalDateTime;
import java.util.List;

public interface ClubTrainingSessionRepository extends MongoRepository<ClubTrainingSession, String> {

    /**
     * Read-only list projection: leaves the raw GPX upload in the database (it is only served by
     * the GPX download endpoint). Sessions loaded this way must never be saved back — use
     * {@code findById} or the recurring-template finders before mutating.
     */
    String WITHOUT_GPX = "{ 'gpxData': 0 }";

    @Query(fields = WITHOUT_GPX)
    List<ClubTrainingSession> findByClubIdOrderByScheduledAtDesc(String clubId);
    List<ClubTrainingSession> findByRecurringTemplateId(String recurringTemplateId);
    List<ClubTrainingSession> findByRecurringTemplateIdAndScheduledAtBetween(String recurringTemplateId, LocalDateTime start, LocalDateTime end);
    @Query(fields = WITHOUT_GPX)
    List<ClubTrainingSession> findByClubIdAndScheduledAtBetween(String clubId, LocalDateTime start, LocalDateTime end);
    @Query(fields = WITHOUT_GPX)
    List<ClubTrainingSession> findByClubIdInAndScheduledAtBetween(List<String> clubIds, LocalDateTime start, LocalDateTime end);
    @Query(fields = WITHOUT_GPX)
    List<ClubTrainingSession> findByResponsibleCoachIdAndLinkedTrainingIdIsNullAndScheduledAtBetween(
            String responsibleCoachId, LocalDateTime from, LocalDateTime to);
    List<ClubTrainingSession> findByRecurringTemplateIdAndScheduledAtAfter(String recurringTemplateId, LocalDateTime after);
    @Query(fields = WITHOUT_GPX)
    List<ClubTrainingSession> findByParticipantIdsContainingAndLinkedTrainingIdIsNotNullAndCancelledFalse(String userId);
    boolean existsByParticipantIdsContainingAndLinkedTrainingIdAndCancelledFalse(String userId, String linkedTrainingId);

    @Query(fields = WITHOUT_GPX)
    List<ClubTrainingSession> findByClubIdAndCategoryAndScheduledAtBetween(
            String clubId, SessionCategory category, LocalDateTime start, LocalDateTime end);
    @Query(fields = WITHOUT_GPX)
    List<ClubTrainingSession> findByClubIdAndCategoryOrderByScheduledAtDesc(String clubId, SessionCategory category);
}
