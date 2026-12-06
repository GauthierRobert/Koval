package com.koval.trainingplannerbackend.pacing;

import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;

import java.util.List;

public interface PacingPlanRepository extends MongoRepository<PacingPlan, String> {

    /** Saved plans of a user, newest first, without the (large) segment/route payload. */
    @Query(value = "{ 'userId': ?0 }", fields = "{ 'plan.bikeSegments': 0, 'plan.runSegments': 0, "
            + "'plan.bikeRouteCoordinates': 0, 'plan.runRouteCoordinates': 0 }",
            sort = "{ 'createdAt': -1 }")
    List<PacingPlan> findSummariesByUserId(String userId);
}
