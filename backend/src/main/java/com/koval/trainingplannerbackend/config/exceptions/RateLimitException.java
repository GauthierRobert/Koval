package com.koval.trainingplannerbackend.config.exceptions;

import java.time.Duration;

/**
 * Thrown when a caller exceeds a request budget. Rendered as HTTP 429 by the global exception
 * handler, with a {@code Retry-After} header when {@link #getRetryAfter()} is known.
 */
public class RateLimitException extends RuntimeException {

    private final String code;
    private final Duration retryAfter;

    public RateLimitException(String message) {
        this(message, null);
    }

    public RateLimitException(String message, Duration retryAfter) {
        super(message);
        this.code = "RATE_LIMIT_EXCEEDED";
        this.retryAfter = retryAfter;
    }

    public String getCode() {
        return code;
    }

    /** How long the caller should wait before retrying, or {@code null} when unknown. */
    public Duration getRetryAfter() {
        return retryAfter;
    }

    /** Retry-After in whole seconds (at least 1), or {@code null} when unknown. */
    public Long getRetryAfterSeconds() {
        if (retryAfter == null) return null;
        long millis = retryAfter.toMillis();
        return Math.max(1L, (millis + 999) / 1000);
    }
}
