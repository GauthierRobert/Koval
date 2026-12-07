package com.koval.trainingplannerbackend.config.ratelimit;

import com.koval.trainingplannerbackend.config.RequestRateLimiter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.server.PathContainer;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.servlet.HandlerInterceptor;

import java.util.List;

/**
 * Applies {@link RateLimitRules} before the controller runs. Runs after Spring Security, so the
 * authenticated user is known; a {@code RateLimitException} thrown here goes through the global
 * exception handler (HTTP 429 + Retry-After) like one thrown by a controller.
 */
public class RateLimitInterceptor implements HandlerInterceptor {

    private final RequestRateLimiter rateLimiter;
    private final List<RateLimitRule> rules;

    public RateLimitInterceptor(RequestRateLimiter rateLimiter, List<RateLimitRule> rules) {
        this.rateLimiter = rateLimiter;
        this.rules = rules;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        String method = request.getMethod();
        PathContainer path = null; // parsed once, on the first rule whose method matches
        for (RateLimitRule rule : rules) {
            if (!rule.matchesMethod(method)) continue;
            if (path == null) path = PathContainer.parsePath(pathWithinApplication(request));
            if (rule.matchesPath(path)) {
                rateLimiter.check(rule.bucket(), callerKey(rule, request), rule.max(), rule.window());
            }
        }
        return true;
    }

    private static String callerKey(RateLimitRule rule, HttpServletRequest request) {
        if (rule.key() == RateLimitRule.Key.USER) {
            Authentication auth = SecurityContextHolder.getContext().getAuthentication();
            if (auth != null && auth.isAuthenticated() && !(auth instanceof AnonymousAuthenticationToken)
                    && auth.getPrincipal() instanceof String userId && !userId.isBlank()) {
                return "user:" + userId;
            }
        }
        return "ip:" + ClientAddress.of(request);
    }

    private static String pathWithinApplication(HttpServletRequest request) {
        String uri = request.getRequestURI();
        String contextPath = request.getContextPath();
        if (contextPath != null && !contextPath.isEmpty() && uri.startsWith(contextPath)) {
            uri = uri.substring(contextPath.length());
        }
        return uri.isEmpty() ? "/" : uri;
    }
}
