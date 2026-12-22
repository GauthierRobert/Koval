package com.koval.trainingplannerbackend.config.ratelimit;

import com.koval.trainingplannerbackend.config.ErrorResponse;
import com.koval.trainingplannerbackend.config.GlobalExceptionHandler;
import com.koval.trainingplannerbackend.config.RequestRateLimiter;
import com.koval.trainingplannerbackend.config.exceptions.RateLimitException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.Duration;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class RateLimitInterceptorTest {

    private final RateLimitInterceptor interceptor =
            new RateLimitInterceptor(new RequestRateLimiter(), RateLimitRules.defaults());

    @AfterEach
    void clearContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void oauthToken_overBudgetFromOneAddress_throws() {
        for (int i = 0; i < 30; i++) {
            interceptor.preHandle(request("POST", "/oauth/token", "10.0.0.1"), new MockHttpServletResponse(), null);
        }

        assertThatThrownBy(() -> interceptor.preHandle(
                request("POST", "/oauth/token", "10.0.0.1"), new MockHttpServletResponse(), null))
                .isInstanceOf(RateLimitException.class);
        // Another address still has its own budget.
        assertThat(interceptor.preHandle(request("POST", "/oauth/token", "10.0.0.2"), new MockHttpServletResponse(), null))
                .isTrue();
    }

    @Test
    void ipRule_usesLastForwardedForEntry() {
        for (int i = 0; i < 20; i++) {
            MockHttpServletRequest req = request("POST", "/api/auth/mobile/exchange", "169.254.1.1");
            req.addHeader("X-Forwarded-For", "1.1.1." + i + ", 203.0.113.7");
            interceptor.preHandle(req, new MockHttpServletResponse(), null);
        }
        MockHttpServletRequest spoofed = request("POST", "/api/auth/mobile/exchange", "169.254.1.1");
        spoofed.addHeader("X-Forwarded-For", "9.9.9.9, 203.0.113.7");

        assertThatThrownBy(() -> interceptor.preHandle(spoofed, new MockHttpServletResponse(), null))
                .isInstanceOf(RateLimitException.class);
    }

    @Test
    void userRule_keysByAuthenticatedUser() {
        RateLimitInterceptor strict = new RateLimitInterceptor(new RequestRateLimiter(), List.of(
                RateLimitRule.of("fit", "POST", 1, Duration.ofHours(1), RateLimitRule.Key.USER, "/api/sessions/*/fit")));
        authenticate("alice");
        strict.preHandle(request("POST", "/api/sessions/s1/fit", "10.0.0.1"), new MockHttpServletResponse(), null);

        assertThatThrownBy(() -> strict.preHandle(
                request("POST", "/api/sessions/s2/fit", "10.0.0.9"), new MockHttpServletResponse(), null))
                .isInstanceOf(RateLimitException.class);

        authenticate("bob");
        assertThat(strict.preHandle(request("POST", "/api/sessions/s1/fit", "10.0.0.1"), new MockHttpServletResponse(), null))
                .isTrue();
    }

    @Test
    void rules_ignoreOtherMethodsAndPaths() {
        RateLimitInterceptor strict = new RateLimitInterceptor(new RequestRateLimiter(), List.of(
                RateLimitRule.of("fit", "POST", 1, Duration.ofHours(1), RateLimitRule.Key.USER, "/api/sessions/*/fit")));
        for (int i = 0; i < 5; i++) {
            assertThat(strict.preHandle(request("GET", "/api/sessions/s1/fit", "10.0.0.1"), new MockHttpServletResponse(), null)).isTrue();
            assertThat(strict.preHandle(request("POST", "/api/sessions/s1", "10.0.0.1"), new MockHttpServletResponse(), null)).isTrue();
        }
    }

    @Test
    void defaults_coverAuthUploadAndNotationEndpoints() {
        List<RateLimitRule> rules = RateLimitRules.defaults();
        assertThat(matches(rules, "GET", "/api/auth/google/callback")).isTrue();
        assertThat(matches(rules, "GET", "/api/integration/nolio/callback")).isTrue();
        assertThat(matches(rules, "POST", "/api/auth/link/strava/callback")).isTrue();
        assertThat(matches(rules, "POST", "/api/media/upload-url")).isTrue();
        assertThat(matches(rules, "POST", "/api/races/r1/gpx/BIKE")).isTrue();
        assertThat(matches(rules, "POST", "/api/plans/notation")).isTrue();
        assertThat(matches(rules, "POST", "/api/trainings/notation/batch")).isTrue();
        assertThat(matches(rules, "POST", "/api/integration/strava/import-history")).isTrue();
        assertThat(matches(rules, "POST", "/api/pacing/generate-from-race")).isTrue();
        assertThat(matches(rules, "GET", "/api/trainings")).isFalse();
    }

    @Test
    void globalHandler_rendersRetryAfterHeader() {
        MockHttpServletRequest req = request("POST", "/oauth/token", "10.0.0.1");
        ResponseEntity<ErrorResponse> response = new GlobalExceptionHandler()
                .handleRateLimit(new RateLimitException("slow down", Duration.ofMillis(1500)), req);

        assertThat(response.getStatusCode().value()).isEqualTo(429);
        assertThat(response.getHeaders().getFirst(HttpHeaders.RETRY_AFTER)).isEqualTo("2");
        assertThat(response.getBody().code()).isEqualTo("RATE_LIMIT_EXCEEDED");
    }

    private static boolean matches(List<RateLimitRule> rules, String method, String path) {
        return rules.stream().anyMatch(r -> r.matches(method, path));
    }

    private static void authenticate(String userId) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(userId, null, List.of()));
    }

    private static MockHttpServletRequest request(String method, String path, String remoteAddr) {
        MockHttpServletRequest request = new MockHttpServletRequest(method, path);
        request.setRemoteAddr(remoteAddr);
        return request;
    }
}
