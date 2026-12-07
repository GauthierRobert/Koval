package com.koval.trainingplannerbackend.plan;

import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface TrainingPlanRepository extends MongoRepository<TrainingPlan, String> {

    List<TrainingPlan> findByCreatedByOrderByCreatedAtDesc(String userId);

    List<TrainingPlan> findByCreatedByAndStatus(String userId, PlanStatus status);

    List<TrainingPlan> findByAthleteIdsContaining(String athleteId);

    List<TrainingPlan> findByAthleteIdsContainingAndStatus(String athleteId, PlanStatus status);

    /** Plan header fields only (no weeks): what an "active plan" summary reads. Never save these. */
    String ACTIVE_PLAN_HEADER = "{ 'title': 1, 'status': 1, 'startDate': 1, 'durationWeeks': 1 }";

    /** {@link #findByCreatedByAndStatus}, header fields only. */
    @Query(fields = ACTIVE_PLAN_HEADER)
    List<TrainingPlan> findHeadersByCreatedByAndStatus(String userId, PlanStatus status);

    /** {@link #findByAthleteIdsContainingAndStatus}, header fields only. */
    @Query(fields = ACTIVE_PLAN_HEADER)
    List<TrainingPlan> findHeadersByAthleteIdsContainingAndStatus(String athleteId, PlanStatus status);
}
