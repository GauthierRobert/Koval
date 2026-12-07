package com.koval.trainingplannerbackend.config.ratelimit;

import org.springframework.http.server.PathContainer;
import org.springframework.web.util.pattern.PathPattern;
import org.springframework.web.util.pattern.PathPatternParser;

import java.time.Duration;
import java.util.Arrays;
import java.util.List;

/**
 * One request budget applied by {@link RateLimitInterceptor}: every request whose method and path
 * match shares the {@link #bucket()} counter of its caller (user id when authenticated, otherwise
 * the client address, or always the client address when {@link Key#IP}).
 */
public record RateLimitRule(String bucket, String method, List<PathPattern> patterns,
                            int max, Duration window, Key key) {

    public enum Key {
        /** Client address: for unauthenticated endpoints (login callbacks, OAuth token exchange). */
        IP,
        /** Authenticated user id, falling back to the client address. */
        USER
    }

    public static RateLimitRule of(String bucket, String method, int max, Duration window, Key key,
                                   String... patterns) {
        PathPatternParser parser = PathPatternParser.defaultInstance;
        return new RateLimitRule(bucket, method,
                Arrays.stream(patterns).map(parser::parse).toList(), max, window, key);
    }

    public boolean matches(String requestMethod, String path) {
        return matchesMethod(requestMethod) && matchesPath(PathContainer.parsePath(path));
    }

    /** True when the request method is this rule's (case-insensitive). */
    public boolean matchesMethod(String requestMethod) {
        return method.equalsIgnoreCase(requestMethod);
    }

    /** True when one of this rule's patterns matches the already parsed request path. */
    public boolean matchesPath(PathContainer path) {
        return patterns.stream().anyMatch(p -> p.matches(path));
    }
}
