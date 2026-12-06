package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.config.RequestRateLimiter;
import com.koval.trainingplannerbackend.config.exceptions.RateLimitException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.model.ToolContext;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.ai.tool.definition.ToolDefinition;
import org.springframework.ai.tool.metadata.ToolMetadata;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.Duration;
import java.util.function.Supplier;

/**
 * Decorates every MCP tool with per-user rate limiting and one log line per call: tool name, caller
 * id, outcome and latency. Arguments and results are never logged (they carry athlete data).
 *
 * <p>The limit is a sliding window per user shared by all tools ({@link RequestRateLimiter}); when
 * it is hit the call fails before reaching the adapter and the client gets an error tool result.</p>
 */
class ObservedToolCallback implements ToolCallback {

    private static final Logger log = LoggerFactory.getLogger(ObservedToolCallback.class);
    static final String RATE_LIMIT_BUCKET = "mcp-tool";

    private final ToolCallback delegate;
    private final RequestRateLimiter rateLimiter;
    private final int maxCallsPerWindow;
    private final Duration window;

    ObservedToolCallback(ToolCallback delegate, RequestRateLimiter rateLimiter,
                         int maxCallsPerWindow, Duration window) {
        this.delegate = delegate;
        this.rateLimiter = rateLimiter;
        this.maxCallsPerWindow = maxCallsPerWindow;
        this.window = window;
    }

    @Override
    public ToolDefinition getToolDefinition() {
        return delegate.getToolDefinition();
    }

    @Override
    public ToolMetadata getToolMetadata() {
        return delegate.getToolMetadata();
    }

    @Override
    public String call(String toolInput) {
        return observe(() -> delegate.call(toolInput));
    }

    @Override
    public String call(String toolInput, ToolContext toolContext) {
        return observe(() -> delegate.call(toolInput, toolContext));
    }

    private String observe(Supplier<String> invocation) {
        String tool = delegate.getToolDefinition().name();
        String userId = currentUserId();
        long start = System.nanoTime();
        try {
            rateLimiter.check(RATE_LIMIT_BUCKET, userId, maxCallsPerWindow, window);
        } catch (RateLimitException e) {
            log.warn("mcp tool={} user={} outcome=rate_limited", tool, userId);
            throw e;
        }
        try {
            String result = invocation.get();
            log.info("mcp tool={} user={} outcome=ok latencyMs={}", tool, userId, elapsedMs(start));
            return result;
        } catch (RuntimeException e) {
            log.warn("mcp tool={} user={} outcome=error error={} latencyMs={}",
                    tool, userId, e.getClass().getSimpleName(), elapsedMs(start));
            throw e;
        }
    }

    private static long elapsedMs(long startNanos) {
        return (System.nanoTime() - startNanos) / 1_000_000;
    }

    private static String currentUserId() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null && auth.getPrincipal() instanceof String id ? id : "anonymous";
    }
}
