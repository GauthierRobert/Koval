package com.koval.trainingplannerbackend.race;

import com.koval.trainingplannerbackend.config.startup.StartupTask;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Sets the {@code hasSwimGpx}/{@code hasBikeGpx}/{@code hasRunGpx} flags on races whose GPX was
 * stored before the flags existed. Race list queries project the GPX blobs away and rely on the
 * flags. Idempotent (touches only races still missing a flag) and never fatal. Runs once, in the
 * background, as a {@link StartupTask}: races saved since then carry their flags.
 */
@Component
public class RaceGpxFlagBackfill implements StartupTask {

    private static final Logger log = LoggerFactory.getLogger(RaceGpxFlagBackfill.class);
    private static final List<String> GPX_FIELDS = List.of("swimGpx", "bikeGpx", "runGpx");

    private final MongoTemplate mongoTemplate;

    public RaceGpxFlagBackfill(MongoTemplate mongoTemplate) {
        this.mongoTemplate = mongoTemplate;
    }

    @Override
    public String id() {
        return "race-gpx-flags-v1";
    }

    @Override
    public boolean run() {
        boolean complete = true;
        for (String field : GPX_FIELDS) {
            String flag = RaceService.gpxFlagField(field);
            try {
                long updated = mongoTemplate.updateMulti(
                        new Query(Criteria.where(field).ne(null).and(flag).ne(true)),
                        Update.update(flag, true), Race.class).getModifiedCount();
                if (updated > 0) log.info("Backfilled {} on {} races", flag, updated);
            } catch (RuntimeException e) {
                log.warn("Could not backfill {}: {}", flag, e.getMessage());
                complete = false;
            }
        }
        return complete;
    }
}
