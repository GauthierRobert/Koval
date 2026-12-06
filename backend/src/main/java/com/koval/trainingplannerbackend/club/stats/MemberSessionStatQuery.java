package com.koval.trainingplannerbackend.club.stats;

import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;

/**
 * Loads the light {@link MemberSessionStat} projection of members' completed sessions. Served by
 * the {@code userId_completedAt_idx} index of {@code completed_sessions}.
 */
@Component
public class MemberSessionStatQuery {

    private static final String COLLECTION = "completed_sessions";

    private final MongoTemplate mongoTemplate;

    public MemberSessionStatQuery(MongoTemplate mongoTemplate) {
        this.mongoTemplate = mongoTemplate;
    }

    /** Sessions of the given users completed in {@code [from, to)}. */
    public List<MemberSessionStat> findForUsers(Collection<String> userIds, LocalDateTime from, LocalDateTime to) {
        if (userIds == null || userIds.isEmpty()) return List.of();
        Query query = new Query(Criteria.where("userId").in(userIds)
                .and("completedAt").gte(from).lt(to));
        query.fields().include(MemberSessionStat.FIELDS).exclude("_id");
        return mongoTemplate.find(query, MemberSessionStat.class, COLLECTION);
    }
}
