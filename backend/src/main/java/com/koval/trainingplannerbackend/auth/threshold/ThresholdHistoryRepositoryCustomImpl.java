package com.koval.trainingplannerbackend.auth.threshold;

import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;

import java.util.EnumSet;
import java.util.Set;

/** Fragment implementation of {@link ThresholdHistoryRepositoryCustom}, picked up by Spring Data. */
public class ThresholdHistoryRepositoryCustomImpl implements ThresholdHistoryRepositoryCustom {

    private final MongoTemplate mongoTemplate;

    public ThresholdHistoryRepositoryCustomImpl(MongoTemplate mongoTemplate) {
        this.mongoTemplate = mongoTemplate;
    }

    @Override
    public Set<ThresholdType> findRecordedTypes(String userId) {
        Set<ThresholdType> types = EnumSet.noneOf(ThresholdType.class);
        // Enums are stored by name.
        mongoTemplate.findDistinct(Query.query(Criteria.where("userId").is(userId)), "type",
                        ThresholdHistoryEntry.class, String.class)
                .forEach(name -> types.add(ThresholdType.valueOf(name)));
        return types;
    }
}
