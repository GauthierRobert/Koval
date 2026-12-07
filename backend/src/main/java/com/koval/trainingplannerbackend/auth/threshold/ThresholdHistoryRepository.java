package com.koval.trainingplannerbackend.auth.threshold;

import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;

public interface ThresholdHistoryRepository extends MongoRepository<ThresholdHistoryEntry, String>,
        ThresholdHistoryRepositoryCustom {

    List<ThresholdHistoryEntry> findByUserIdOrderByEffectiveFromAscRecordedAtAsc(String userId);

    boolean existsByUserId(String userId);

    boolean existsByUserIdAndType(String userId, ThresholdType type);
}
