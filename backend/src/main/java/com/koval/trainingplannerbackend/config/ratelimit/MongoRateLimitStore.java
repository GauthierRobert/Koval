package com.koval.trainingplannerbackend.config.ratelimit;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;

/**
 * Fixed-window counter shared by every instance: one atomic {@code findAndModify} ($inc, upsert)
 * per call on {@code rate_limit_counters}. A window allows {@code max} calls; at a window boundary
 * a burst of up to 2×max is possible, which is acceptable for abuse protection.
 *
 * <p>Fails open: if MongoDB is unreachable the call is allowed (and logged), so the limiter never
 * turns a database hiccup into an outage of the protected endpoint.
 */
public class MongoRateLimitStore implements RateLimitStore {

    private static final Logger log = LoggerFactory.getLogger(MongoRateLimitStore.class);

    /** Keep expired windows a little longer than needed so clock skew never resets a window early. */
    private static final Duration EXPIRY_GRACE = Duration.ofMinutes(1);

    private final MongoTemplate mongoTemplate;
    private final Clock clock;

    public MongoRateLimitStore(MongoTemplate mongoTemplate) {
        this(mongoTemplate, Clock.systemUTC());
    }

    public MongoRateLimitStore(MongoTemplate mongoTemplate, Clock clock) {
        this.mongoTemplate = mongoTemplate;
        this.clock = clock;
    }

    @Override
    public Optional<Duration> tryAcquire(String key, int max, Duration window) {
        long windowMillis = Math.max(1, window.toMillis());
        long now = clock.millis();
        long windowStart = now - Math.floorMod(now, windowMillis);
        long windowEnd = windowStart + windowMillis;

        try {
            Query query = Query.query(Criteria.where("_id").is(key + '|' + windowStart));
            Update update = new Update()
                    .inc("count", 1)
                    .setOnInsert("expireAt", Instant.ofEpochMilli(windowEnd).plus(EXPIRY_GRACE));
            RateLimitCounter counter = mongoTemplate.findAndModify(query, update,
                    FindAndModifyOptions.options().upsert(true).returnNew(true), RateLimitCounter.class);
            long count = counter == null ? 1 : counter.getCount();
            if (count > max) {
                return Optional.of(Duration.ofMillis(Math.max(1, windowEnd - now)));
            }
            return Optional.empty();
        } catch (RuntimeException e) {
            log.warn("Rate limit store unavailable, allowing request for {}: {}", bucketOf(key), e.getMessage());
            return Optional.empty();
        }
    }

    private static String bucketOf(String key) {
        int sep = key.indexOf(':');
        return sep < 0 ? key : key.substring(0, sep);
    }
}
