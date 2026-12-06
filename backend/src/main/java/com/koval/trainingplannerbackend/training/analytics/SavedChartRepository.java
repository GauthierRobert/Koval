package com.koval.trainingplannerbackend.training.analytics;

import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;

public interface SavedChartRepository extends MongoRepository<SavedChart, String> {

    List<SavedChart> findByUserIdOrderByCreatedAtAsc(String userId);

    long countByUserId(String userId);
}
