package com.koval.trainingplannerbackend.integration.webhook;

import com.koval.trainingplannerbackend.config.RequestRateLimiter;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Duration;

/**
 * Per-IP throttle for the public webhook endpoints. The limit is generous (providers deliver in
 * bursts after an outage or a backfill) and only meant to stop a flood from one address; a
 * throttled call gets 429, which every provider retries later.
 */
@Component
public class WebhookRateLimiter {

    private static final Duration WINDOW = Duration.ofMinutes(1);

    private final RequestRateLimiter rateLimiter;
    private final int perMinutePerIp;

    public WebhookRateLimiter(RequestRateLimiter rateLimiter,
                              @Value("${integration.webhook.rate-limit-per-minute:600}") int perMinutePerIp) {
        this.rateLimiter = rateLimiter;
        this.perMinutePerIp = perMinutePerIp;
    }

    /** Throws {@code RateLimitException} (429) when {@code request}'s IP exceeded the limit for {@code provider}. */
    public void check(String provider, HttpServletRequest request) {
        rateLimiter.check("webhook-" + provider, clientIp(request), perMinutePerIp, WINDOW);
    }

    /** Last X-Forwarded-For hop (the one added by Google's front end), else the socket address. */
    static String clientIp(HttpServletRequest request) {
        if (request == null) return null;
        String xff = request.getHeader("X-Forwarded-For");
        if (xff != null && !xff.isBlank()) {
            String[] parts = xff.split(",");
            return parts[parts.length - 1].trim();
        }
        return request.getRemoteAddr();
    }
}
