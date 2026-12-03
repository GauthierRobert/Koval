package com.koval.trainingplannerbackend.config;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.koval.trainingplannerbackend.config.exceptions.RateLimitException;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;

/**
 * Small in-memory sliding-window limiter for expensive or abusable endpoints (LLM-backed searches,
 * OAuth client registration). Keys are bounded by a Caffeine cache, so an attacker rotating keys
 * cannot grow the heap without limit. Limits are per instance: with N Cloud Run instances the
 * effective ceiling is N times higher, which is acceptable for cost/abuse protection.
 */
@Component
public class RequestRateLimiter {

    private final Cache<String, Deque<Long>> windows = Caffeine.newBuilder()
            .maximumSize(50_000)
            .expireAfterAccess(Duration.ofHours(2))
            .build();

    /**
     * Record one call for {@code bucket}/{@code key}; throws {@link RateLimitException} if more than
     * {@code max} calls happened within {@code window}.
     */
    public void check(String bucket, String key, int max, Duration window) {
        String cacheKey = bucket + ':' + (key == null ? "anonymous" : key);
        Deque<Long> calls = windows.get(cacheKey, k -> new ArrayDeque<>());
        long now = System.currentTimeMillis();
        long cutoff = now - window.toMillis();
        synchronized (calls) {
            while (!calls.isEmpty() && calls.peekFirst() < cutoff) {
                calls.pollFirst();
            }
            if (calls.size() >= max) {
                throw new RateLimitException("Too many requests. Please try again later.");
            }
            calls.addLast(now);
        }
    }
}
