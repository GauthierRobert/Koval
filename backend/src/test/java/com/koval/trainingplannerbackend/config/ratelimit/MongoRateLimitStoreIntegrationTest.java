package com.koval.trainingplannerbackend.config.ratelimit;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

class MongoRateLimitStoreIntegrationTest extends BaseIntegrationTest {

    private final InMemoryRateLimitStoreTest.MutableClock clock =
            new InMemoryRateLimitStoreTest.MutableClock(Instant.parse("2026-01-01T10:00:10Z"));

    @Test
    void tryAcquire_countsAcrossStoreInstances_givenSameKey() {
        // Two stores on the same database behave like two Cloud Run instances.
        MongoRateLimitStore first = new MongoRateLimitStore(mongoTemplate, clock);
        MongoRateLimitStore second = new MongoRateLimitStore(mongoTemplate, clock);

        assertThat(first.tryAcquire("b:k", 2, Duration.ofMinutes(1))).isEmpty();
        assertThat(second.tryAcquire("b:k", 2, Duration.ofMinutes(1))).isEmpty();

        assertThat(first.tryAcquire("b:k", 2, Duration.ofMinutes(1)))
                .contains(Duration.ofSeconds(50));
    }

    @Test
    void tryAcquire_nextWindow_startsFromZero() {
        MongoRateLimitStore store = new MongoRateLimitStore(mongoTemplate, clock);
        store.tryAcquire("b:k", 1, Duration.ofMinutes(1));
        assertThat(store.tryAcquire("b:k", 1, Duration.ofMinutes(1))).isPresent();

        clock.advance(Duration.ofMinutes(1));

        assertThat(store.tryAcquire("b:k", 1, Duration.ofMinutes(1))).isEmpty();
    }

    @Test
    void tryAcquire_storesExpiryAfterWindowEnd_forTtlPurge() {
        MongoRateLimitStore store = new MongoRateLimitStore(mongoTemplate, clock);
        store.tryAcquire("b:k", 5, Duration.ofMinutes(1));

        RateLimitCounter counter = mongoTemplate.findAll(RateLimitCounter.class).getFirst();
        assertThat(counter.getCount()).isEqualTo(1);
        assertThat(counter.getExpireAt()).isAfter(Instant.parse("2026-01-01T10:01:00Z"));
    }
}
