package com.koval.trainingplannerbackend.auth.threshold;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.config.startup.StartupTask;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;

import java.util.Arrays;

/**
 * One-off seed of the threshold history: records every athlete's current threshold values as a
 * baseline, so sessions keep the reference they were measured against once a value changes.
 * Idempotent (users that already have history are skipped) and run in the background as a
 * {@link StartupTask}.
 */
@Component
public class ThresholdHistorySeedTask implements StartupTask {

    private static final Logger log = LoggerFactory.getLogger(ThresholdHistorySeedTask.class);
    private static final String[] THRESHOLD_FIELDS = {
            "ftp", "functionalThresholdPace", "criticalSwimSpeed", "lthr", "maxHr", "restingHr", "weightKg"};

    private final MongoTemplate mongoTemplate;
    private final ThresholdHistoryService historyService;

    public ThresholdHistorySeedTask(MongoTemplate mongoTemplate, ThresholdHistoryService historyService) {
        this.mongoTemplate = mongoTemplate;
        this.historyService = historyService;
    }

    @Override
    public String id() {
        return "threshold-history-seed-v1";
    }

    @Override
    public boolean run() {
        Criteria anyThreshold = new Criteria().orOperator(Arrays.stream(THRESHOLD_FIELDS)
                .map(f -> Criteria.where(f).ne(null))
                .toArray(Criteria[]::new));
        Query query = new Query(anyThreshold);
        query.fields().include(THRESHOLD_FIELDS).include("createdAt");
        try (var users = mongoTemplate.stream(query, User.class)) {
            int[] written = {0};
            users.forEach(user -> written[0] += historyService.seedBaseline(user));
            if (written[0] > 0) log.info("Seeded {} threshold history entries", written[0]);
            return true;
        } catch (RuntimeException e) {
            log.warn("Threshold history seed failed: {}", e.getMessage());
            return false;
        }
    }
}
