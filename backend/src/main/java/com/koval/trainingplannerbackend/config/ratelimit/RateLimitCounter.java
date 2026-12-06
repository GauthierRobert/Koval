package com.koval.trainingplannerbackend.config.ratelimit;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

/**
 * One fixed-window counter of {@link MongoRateLimitStore}: {@code _id} is {@code key|windowStart}.
 * The TTL index on {@link #expireAt} lets MongoDB purge expired windows on its own.
 */
@Document(collection = "rate_limit_counters")
public class RateLimitCounter {

    @Id
    private String id;

    private long count;

    @Indexed(name = "expireAt_ttl", expireAfter = "0s")
    private Instant expireAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public long getCount() { return count; }
    public void setCount(long count) { this.count = count; }

    public Instant getExpireAt() { return expireAt; }
    public void setExpireAt(Instant expireAt) { this.expireAt = expireAt; }
}
