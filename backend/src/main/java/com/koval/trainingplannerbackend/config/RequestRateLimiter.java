package com.koval.trainingplannerbackend.config;

import com.koval.trainingplannerbackend.config.exceptions.RateLimitException;
import com.koval.trainingplannerbackend.config.ratelimit.InMemoryRateLimitStore;
import com.koval.trainingplannerbackend.config.ratelimit.MongoRateLimitStore;
import com.koval.trainingplannerbackend.config.ratelimit.RateLimitStore;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Locale;
import java.util.Optional;

/**
 * Request limiter for expensive or abusable endpoints (LLM-backed searches, OAuth token/registration,
 * login callbacks, uploads, notation imports).
 *
 * <p>Backed by a {@link RateLimitStore} picked at runtime from {@code rate-limit.store}
 * ({@code RATE_LIMIT_STORE}):
 * <ul>
 *   <li>{@code memory} (default): per-instance sliding window. With N Cloud Run instances the
 *       effective ceiling is N times higher.</li>
 *   <li>{@code mongo}: fixed window shared by every instance ({@code rate_limit_counters}, TTL
 *       purged). Fails open if MongoDB is unreachable.</li>
 * </ul>
 * The choice is read at runtime (not through a bean condition) so it also works in the native
 * image, whose bean conditions are fixed at build time.
 */
@Component
public class RequestRateLimiter {

    private static final Logger log = LoggerFactory.getLogger(RequestRateLimiter.class);

    private final ObjectProvider<MongoTemplate> mongoTemplate;
    private volatile RateLimitStore store;

    /** In-memory limiter, for unit tests and code built outside Spring. */
    public RequestRateLimiter() {
        this(new InMemoryRateLimitStore());
    }

    public RequestRateLimiter(RateLimitStore store) {
        this.mongoTemplate = null;
        this.store = store;
    }

    @Autowired
    public RequestRateLimiter(ObjectProvider<MongoTemplate> mongoTemplate,
                              @Value("${rate-limit.store:memory}") String storeType) {
        this.mongoTemplate = mongoTemplate;
        boolean distributed = "mongo".equals(storeType == null ? "" : storeType.trim().toLowerCase(Locale.ROOT));
        if (!distributed) {
            this.store = new InMemoryRateLimitStore();
        }
    }

    /**
     * Record one call for {@code bucket}/{@code key}; throws {@link RateLimitException} (HTTP 429
     * with Retry-After) if more than {@code max} calls happened within {@code window}.
     */
    public void check(String bucket, String key, int max, Duration window) {
        String storeKey = bucket + ':' + (key == null ? "anonymous" : key);
        Optional<Duration> retryAfter = store().tryAcquire(storeKey, max, window);
        if (retryAfter.isPresent()) {
            log.info("Rate limit hit for bucket {}", bucket);
            throw new RateLimitException("Too many requests. Please try again later.", retryAfter.get());
        }
    }

    private RateLimitStore store() {
        RateLimitStore current = store;
        if (current == null) {
            synchronized (this) {
                if (store == null) {
                    // Created on first use so the Mongo template is not built on the cold-start path.
                    store = new MongoRateLimitStore(mongoTemplate.getObject());
                }
                current = store;
            }
        }
        return current;
    }
}
