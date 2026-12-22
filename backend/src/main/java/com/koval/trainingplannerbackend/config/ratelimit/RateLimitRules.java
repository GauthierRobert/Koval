package com.koval.trainingplannerbackend.config.ratelimit;

import com.koval.trainingplannerbackend.config.ratelimit.RateLimitRule.Key;

import java.time.Duration;
import java.util.List;

/**
 * Budgets for the endpoints that are rate limited by path ({@link RateLimitInterceptor}). Endpoints
 * with caller-specific logic (AI calls, OAuth client registration, webhooks, MCP) call
 * {@code RequestRateLimiter.check} themselves instead.
 *
 * <p>Limits are generous for real use and only stop scripted abuse: credential/code stuffing on the
 * unauthenticated token endpoints, and bulk uploads or parses that cost CPU and storage.
 */
public final class RateLimitRules {

    private static final Duration TEN_MINUTES = Duration.ofMinutes(10);
    private static final Duration ONE_HOUR = Duration.ofHours(1);

    private RateLimitRules() {}

    public static List<RateLimitRule> defaults() {
        return List.of(
                // Unauthenticated: login callbacks and code-for-token exchanges, keyed by address.
                RateLimitRule.of("auth-callback", "GET", 30, TEN_MINUTES, Key.IP,
                        "/api/auth/*/callback", "/api/auth/google/mobile-callback",
                        "/api/integration/nolio/callback"),
                RateLimitRule.of("auth-link-callback", "POST", 30, TEN_MINUTES, Key.USER,
                        "/api/auth/link/*/callback"),
                RateLimitRule.of("auth-mobile-exchange", "POST", 20, TEN_MINUTES, Key.IP,
                        "/api/auth/mobile/exchange"),
                RateLimitRule.of("oauth-token", "POST", 30, TEN_MINUTES, Key.IP,
                        "/oauth/token"),

                // Uploads (FIT/GPX/media/CSV), keyed by user.
                RateLimitRule.of("fit-upload", "POST", 300, ONE_HOUR, Key.USER,
                        "/api/sessions/*/fit"),
                RateLimitRule.of("media-upload", "POST", 120, ONE_HOUR, Key.USER,
                        "/api/media/upload-url"),
                RateLimitRule.of("gpx-upload", "POST", 60, ONE_HOUR, Key.USER,
                        "/api/races/*/gpx/*", "/api/clubs/*/sessions/*/gpx", "/api/pacing/generate",
                        "/api/pacing/generate-from-race"),
                RateLimitRule.of("athlete-import", "POST", 20, ONE_HOUR, Key.USER,
                        "/api/coach/athletes/import"),

                // Cross-session analytics read many sessions (and may parse run FIT files inline).
                RateLimitRule.of("analytics-read", "GET", 300, TEN_MINUTES, Key.USER,
                        "/api/analytics/explorer/sessions", "/api/analytics/intensity-distribution",
                        "/api/analytics/power/*"),

                // Workout/plan notation: previews follow typing in the editor, imports write documents.
                RateLimitRule.of("notation-preview", "POST", 300, TEN_MINUTES, Key.USER,
                        "/api/trainings/notation/parse", "/api/trainings/notation/batch/preview",
                        "/api/plans/notation/preview"),
                RateLimitRule.of("notation-import", "POST", 60, ONE_HOUR, Key.USER,
                        "/api/trainings/notation/batch", "/api/plans/notation"),

                // Manual send of a workout (planned, or to an app's library): each call hits the provider's API.
                RateLimitRule.of("workout-sync-send", "POST", 60, ONE_HOUR, Key.USER,
                        "/api/schedule/*/sync/*", "/api/trainings/*/send/*"),

                // History import pages through the provider's API, whose quota (Strava's above all) is
                // shared by every user of the app: one bucket for all providers.
                RateLimitRule.of("integration-import-history", "POST", 20, ONE_HOUR, Key.USER,
                        "/api/integration/*/import-history"));
    }
}
