package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.config.RequestRateLimiter;
import com.koval.trainingplannerbackend.config.exceptions.RateLimitException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.ai.tool.definition.ToolDefinition;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ObservedToolCallbackTest {

    private final AtomicInteger invocations = new AtomicInteger();

    private final ToolCallback tool = new ToolCallback() {
        @Override
        public ToolDefinition getToolDefinition() {
            return ToolDefinition.builder().name("getSchedule").description("d").inputSchema("{}").build();
        }

        @Override
        public String call(String toolInput) {
            invocations.incrementAndGet();
            if ("boom".equals(toolInput)) throw new IllegalStateException("boom");
            return "ok";
        }
    };

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    private void authenticateAs(String userId) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(userId, null, List.of()));
    }

    @Test
    void call_givenLimitReached_rejectsBeforeInvokingTool() {
        ObservedToolCallback observed = new ObservedToolCallback(tool, new RequestRateLimiter(), 2, Duration.ofMinutes(1));
        authenticateAs("user-1");

        assertThat(observed.call("{}")).isEqualTo("ok");
        assertThat(observed.call("{}")).isEqualTo("ok");
        assertThatThrownBy(() -> observed.call("{}")).isInstanceOf(RateLimitException.class);
        assertThat(invocations).hasValue(2);
    }

    @Test
    void call_givenDifferentUsers_limitsEachUserSeparately() {
        ObservedToolCallback observed = new ObservedToolCallback(tool, new RequestRateLimiter(), 1, Duration.ofMinutes(1));
        authenticateAs("user-1");
        observed.call("{}");
        authenticateAs("user-2");

        assertThat(observed.call("{}")).isEqualTo("ok");
    }

    @Test
    void call_givenToolFailure_rethrowsTheSameException() {
        ObservedToolCallback observed = new ObservedToolCallback(tool, new RequestRateLimiter(), 10, Duration.ofMinutes(1));
        authenticateAs("user-1");

        assertThatThrownBy(() -> observed.call("boom")).isInstanceOf(IllegalStateException.class);
        assertThat(observed.getToolDefinition().name()).isEqualTo("getSchedule");
    }
}
