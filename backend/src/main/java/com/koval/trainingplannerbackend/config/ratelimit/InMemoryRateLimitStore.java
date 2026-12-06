package com.koval.trainingplannerbackend.config.ratelimit;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;

import java.time.Clock;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Optional;

/**
 * Per-instance sliding-window store. Keys are bounded by a Caffeine cache, so an attacker rotating
 * keys cannot grow the heap without limit. With N instances the effective ceiling is N times higher.
 */
public class InMemoryRateLimitStore implements RateLimitStore {

    private final Cache<String, Deque<Long>> windows = Caffeine.newBuilder()
            .maximumSize(50_000)
            .expireAfterAccess(Duration.ofHours(2))
            .build();

    private final Clock clock;

    public InMemoryRateLimitStore() {
        this(Clock.systemUTC());
    }

    public InMemoryRateLimitStore(Clock clock) {
        this.clock = clock;
    }

    @Override
    public Optional<Duration> tryAcquire(String key, int max, Duration window) {
        Deque<Long> calls = windows.get(key, k -> new ArrayDeque<>());
        long now = clock.millis();
        long cutoff = now - window.toMillis();
        synchronized (calls) {
            while (!calls.isEmpty() && calls.peekFirst() <= cutoff) {
                calls.pollFirst();
            }
            if (calls.size() >= max) {
                long oldest = calls.isEmpty() ? now : calls.peekFirst();
                return Optional.of(Duration.ofMillis(Math.max(1, oldest + window.toMillis() - now)));
            }
            calls.addLast(now);
            return Optional.empty();
        }
    }
}
