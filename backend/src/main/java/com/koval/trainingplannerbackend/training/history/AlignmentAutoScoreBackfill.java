package com.koval.trainingplannerbackend.training.history;

import com.koval.trainingplannerbackend.config.startup.StartupTask;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Component;

/**
 * Sets the automatic plan alignment of the sessions linked to a scheduled workout before it was
 * computed on save. Writes only {@code alignmentScore.autoScore}, so the athlete and coach ratings
 * are kept.
 */
@Component
class AlignmentAutoScoreBackfill implements StartupTask {

    private static final Logger log = LoggerFactory.getLogger(AlignmentAutoScoreBackfill.class);

    private final MongoTemplate mongoTemplate;
    private final AlignmentAutoScorer scorer;

    AlignmentAutoScoreBackfill(MongoTemplate mongoTemplate, AlignmentAutoScorer scorer) {
        this.mongoTemplate = mongoTemplate;
        this.scorer = scorer;
    }

    @Override
    public String id() {
        return "alignment-auto-score-v1";
    }

    @Override
    public boolean run() {
        Query linked = new Query(Criteria.where("scheduledWorkoutId").ne(null)
                .and("alignmentScore.autoScore").exists(false));
        linked.fields().exclude("rideProfile", "runProfile");
        long updated = 0;
        try (var sessions = mongoTemplate.stream(linked, CompletedSession.class)) {
            for (CompletedSession session : (Iterable<CompletedSession>) sessions::iterator) {
                Integer auto = scorer.score(session);
                if (auto == null) continue;
                mongoTemplate.updateFirst(Query.query(Criteria.where("_id").is(session.getId())),
                        new Update().set("alignmentScore.autoScore", auto), CompletedSession.class);
                updated++;
            }
        }
        if (updated > 0) log.info("AlignmentAutoScoreBackfill: set the plan alignment of {} session(s).", updated);
        return true;
    }
}
