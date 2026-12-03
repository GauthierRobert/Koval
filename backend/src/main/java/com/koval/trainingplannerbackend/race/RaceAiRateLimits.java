package com.koval.trainingplannerbackend.race;

import com.koval.trainingplannerbackend.config.RequestRateLimiter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Duration;

/**
 * Per-user hourly caps on the LLM-backed race endpoints (web search, AI completion): each call
 * spends Anthropic tokens, and anyone can sign up. Exceeding a cap throws
 * {@link com.koval.trainingplannerbackend.config.exceptions.RateLimitException} (429).
 */
@Component
public class RaceAiRateLimits {

    private static final Duration WINDOW = Duration.ofHours(1);

    private final RequestRateLimiter rateLimiter;
    private final int webSearchPerHour;
    private final int aiCompletePerHour;

    public RaceAiRateLimits(RequestRateLimiter rateLimiter,
                            @Value("${races.rate-limit.web-search-per-hour:10}") int webSearchPerHour,
                            @Value("${races.rate-limit.ai-complete-per-hour:20}") int aiCompletePerHour) {
        this.rateLimiter = rateLimiter;
        this.webSearchPerHour = webSearchPerHour;
        this.aiCompletePerHour = aiCompletePerHour;
    }

    public void checkWebSearch(String userId) {
        rateLimiter.check("race-web-search", userId, webSearchPerHour, WINDOW);
    }

    public void checkAiComplete(String userId) {
        rateLimiter.check("race-ai-complete", userId, aiCompletePerHour, WINDOW);
    }
}
