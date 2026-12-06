package com.koval.trainingplannerbackend.config.ratelimit;

import java.time.Duration;
import java.util.Optional;

/** Counts calls per key and decides whether one more is allowed. */
public interface RateLimitStore {

    /**
     * Records one call for {@code key} if it fits in the budget.
     *
     * @return empty when the call is allowed, otherwise how long the caller should wait
     */
    Optional<Duration> tryAcquire(String key, int max, Duration window);
}
