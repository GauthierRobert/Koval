package com.koval.trainingplannerbackend.config.ratelimit;

import com.koval.trainingplannerbackend.config.RequestRateLimiter;
import com.koval.trainingplannerbackend.config.exceptions.RateLimitException;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class InMemoryRateLimitStoreTest {

    private final MutableClock clock = new MutableClock(Instant.parse("2026-01-01T10:00:00Z"));
    private final InMemoryRateLimitStore store = new InMemoryRateLimitStore(clock);

    @Test
    void tryAcquire_withinBudget_allows() {
        for (int i = 0; i < 3; i++) {
            assertThat(store.tryAcquire("b:k", 3, Duration.ofMinutes(1))).isEmpty();
        }
    }

    @Test
    void tryAcquire_overBudget_returnsWaitUntilOldestCallLeavesWindow() {
        store.tryAcquire("b:k", 2, Duration.ofMinutes(1));
        clock.advance(Duration.ofSeconds(20));
        store.tryAcquire("b:k", 2, Duration.ofMinutes(1));

        Optional<Duration> wait = store.tryAcquire("b:k", 2, Duration.ofMinutes(1));

        assertThat(wait).contains(Duration.ofSeconds(40));
    }

    @Test
    void tryAcquire_afterWindowSlides_allowsAgain() {
        store.tryAcquire("b:k", 1, Duration.ofMinutes(1));
        clock.advance(Duration.ofMinutes(1));

        assertThat(store.tryAcquire("b:k", 1, Duration.ofMinutes(1))).isEmpty();
    }

    @Test
    void tryAcquire_keysAreIndependent() {
        store.tryAcquire("b:alice", 1, Duration.ofMinutes(1));

        assertThat(store.tryAcquire("b:bob", 1, Duration.ofMinutes(1))).isEmpty();
        assertThat(store.tryAcquire("b:alice", 1, Duration.ofMinutes(1))).isPresent();
    }

    @Test
    void requestRateLimiter_overBudget_throwsWithRetryAfter() {
        RequestRateLimiter limiter = new RequestRateLimiter(store);
        limiter.check("bucket", "user", 1, Duration.ofMinutes(5));

        assertThatThrownBy(() -> limiter.check("bucket", "user", 1, Duration.ofMinutes(5)))
                .isInstanceOfSatisfying(RateLimitException.class, ex -> {
                    assertThat(ex.getCode()).isEqualTo("RATE_LIMIT_EXCEEDED");
                    assertThat(ex.getRetryAfterSeconds()).isEqualTo(300L);
                });
    }

    @Test
    void requestRateLimiter_nullKey_sharesAnonymousBucket() {
        RequestRateLimiter limiter = new RequestRateLimiter(store);
        limiter.check("bucket", null, 1, Duration.ofMinutes(1));

        assertThatThrownBy(() -> limiter.check("bucket", null, 1, Duration.ofMinutes(1)))
                .isInstanceOf(RateLimitException.class);
    }

    static final class MutableClock extends Clock {
        private Instant now;

        MutableClock(Instant now) {
            this.now = now;
        }

        void advance(Duration duration) {
            now = now.plus(duration);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }
}
