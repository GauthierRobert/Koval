package com.koval.trainingplannerbackend.club.test;

import org.bson.Document;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.aggregation.Aggregation;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Batched lookups for the club test lists: one query for a whole list of tests or iterations
 * instead of one count/lookup per row.
 */
@Component
public class ClubTestCountQueries {

    private final MongoTemplate mongoTemplate;

    public ClubTestCountQueries(MongoTemplate mongoTemplate) {
        this.mongoTemplate = mongoTemplate;
    }

    /** testId → number of iterations (all statuses). Tests without iterations are absent. */
    public Map<String, Long> iterationCountsByTest(Collection<String> testIds) {
        return countBy("testId", testIds, ClubTestIteration.class);
    }

    /** iterationId → number of results. Iterations without results are absent. */
    public Map<String, Long> resultCountsByIteration(Collection<String> iterationIds) {
        return countBy("iterationId", iterationIds, ClubTestResult.class);
    }

    /**
     * OPEN iterations of the given tests, grouped by test id (only {@code testId} and {@code label}
     * are loaded: read-only, never save them).
     */
    public Map<String, List<ClubTestIteration>> openIterationsByTest(Collection<String> testIds) {
        if (testIds.isEmpty()) return Map.of();
        Query query = Query.query(Criteria.where("testId").in(testIds).and("status").is(IterationStatus.OPEN));
        query.fields().include("testId", "label");
        return mongoTemplate.find(query, ClubTestIteration.class).stream()
                .collect(Collectors.groupingBy(ClubTestIteration::getTestId));
    }

    private Map<String, Long> countBy(String field, Collection<String> ids, Class<?> collectionType) {
        if (ids.isEmpty()) return Map.of();
        Aggregation aggregation = Aggregation.newAggregation(
                Aggregation.match(Criteria.where(field).in(ids)),
                Aggregation.group(field).count().as("count"));
        Map<String, Long> counts = new HashMap<>();
        for (Document row : mongoTemplate.aggregate(aggregation, collectionType, Document.class).getMappedResults()) {
            counts.put(row.getString("_id"), ((Number) row.get("count")).longValue());
        }
        return counts;
    }
}
