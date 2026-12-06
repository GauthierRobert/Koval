package com.koval.trainingplannerbackend.race;

import com.koval.trainingplannerbackend.config.startup.StartupTask;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.cache.CacheManager;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Places on the map the races created before they had coordinates: geocodes their location and
 * country with {@link RaceGeocoder}. Paced (one lookup per {@link #PAUSE_MS}) and bounded per run;
 * reports itself incomplete while races remain, so the next start continues. Races whose place
 * cannot be found are marked {@code geocodeFailed} and not retried.
 */
@Component
@ConditionalOnProperty(name = "race.geocoding.enabled", havingValue = "true", matchIfMissing = true)
public class RaceGeocodeBackfill implements StartupTask {

    private static final Logger log = LoggerFactory.getLogger(RaceGeocodeBackfill.class);
    private static final int BATCH = 300;
    private static final long PAUSE_MS = 200;

    private final MongoTemplate mongoTemplate;
    private final RaceGeocoder geocoder;
    private final CacheManager cacheManager;

    public RaceGeocodeBackfill(MongoTemplate mongoTemplate, RaceGeocoder geocoder, CacheManager cacheManager) {
        this.mongoTemplate = mongoTemplate;
        this.geocoder = geocoder;
        this.cacheManager = cacheManager;
    }

    @Override
    public String id() {
        return "race-geocode-v1";
    }

    @Override
    public boolean run() {
        Query query = new Query(Criteria.where("latitude").is(null)
                .and("location").nin(null, "")
                .and("geocodeFailed").ne(true)).limit(BATCH);
        query.fields().include("_id", "location", "country");
        List<Race> races = mongoTemplate.find(query, Race.class);
        int placed = 0;
        for (Race race : races) {
            var found = geocoder.geocode(race.getLocation(), race.getCountry());
            Update update = found
                    .map(c -> new Update().set("latitude", c.latitude()).set("longitude", c.longitude()))
                    .orElseGet(() -> new Update().set("geocodeFailed", true));
            mongoTemplate.updateFirst(new Query(Criteria.where("_id").is(race.getId())), update, Race.class);
            if (found.isPresent()) placed++;
            if (!pause()) return false;
        }
        var cache = cacheManager.getCache("raceMapPins");
        if (cache != null) cache.clear();
        if (!races.isEmpty()) log.info("Geocoded {} of {} races without coordinates", placed, races.size());
        return races.size() < BATCH;
    }

    private static boolean pause() {
        try {
            Thread.sleep(PAUSE_MS);
            return true;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }
}
