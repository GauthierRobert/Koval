package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.config.RequestRateLimiter;
import io.modelcontextprotocol.server.McpServerFeatures.SyncToolSpecification;
import io.modelcontextprotocol.server.McpSyncServer;
import io.modelcontextprotocol.spec.McpSchema;
import org.springframework.ai.mcp.McpToolUtils;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.ai.tool.method.MethodToolCallbackProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.LazyInitializationExcludeFilter;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Duration;
import java.util.Arrays;
import java.util.List;

/**
 * Registers all MCP tool adapters with the Spring AI MCP server.
 *
 * <p>Each {@code @Tool} method becomes a {@link ToolCallback} that is decorated twice:
 * <ul>
 *   <li>{@link SchemaCorrectingToolCallback} hoists nested {@code $defs} in the input schema to the
 *   document root — without it, recursive parameter types (e.g. {@code createTraining}'s workout
 *   elements) advertise unresolvable {@code #/$defs/...} references that strict MCP clients reject;</li>
 *   <li>{@link ObservedToolCallback} applies the per-user rate limit and logs tool, caller, outcome
 *   and latency.</li>
 * </ul>
 * The tools are exposed as {@link SyncToolSpecification}s (picked up by the MCP server
 * auto-configuration alongside any ToolCallbackProvider) rather than as a ToolCallbackProvider,
 * because Spring AI's converter drops tool annotations: here each tool also gets its
 * {@code readOnlyHint}/{@code destructiveHint}/{@code idempotentHint} from
 * {@link McpToolAnnotationsPolicy}.</p>
 */
@Configuration
public class McpServerConfig {

    @Bean
    public List<SyncToolSpecification> mcpTools(McpTrainingTools training,
                                                McpSchedulingTools scheduling,
                                                McpHistoryTools history,
                                                McpCoachTools coach,
                                                McpZoneTools zone,
                                                McpPlanTools plan,
                                                McpGoalTools goal,
                                                McpClubTools club,
                                                McpRaceTools race,
                                                McpProfileTools profile,
                                                McpContextTools context,
                                                McpEffectivenessTools effectiveness,
                                                McpRunningTools running,
                                                McpNotationTools notation,
                                                McpIntegrationTools integration,
                                                McpWellnessTools wellness,
                                                McpPacingTools pacing,
                                                RequestRateLimiter rateLimiter,
                                                @Value("${mcp.rate-limit.calls-per-minute:120}") int callsPerMinute) {
        ToolCallback[] callbacks = MethodToolCallbackProvider.builder()
                .toolObjects(training, scheduling, history, coach, zone, plan, goal, club, race, profile, context,
                        effectiveness, running, notation, integration, wellness, pacing)
                .build()
                .getToolCallbacks();

        return Arrays.stream(callbacks)
                .map(SchemaCorrectingToolCallback::new)
                .map(cb -> new ObservedToolCallback(cb, rateLimiter, callsPerMinute, Duration.ofMinutes(1)))
                .map(McpServerConfig::toAnnotatedSpecification)
                .toList();
    }

    /**
     * Keeps the MCP server eager under {@code spring.main.lazy-initialization} (prod). Nothing
     * injects {@link McpSyncServer}, but creating it is what hands the session factory to the HTTP
     * transport: left lazy, it is never created and every {@code initialize} on {@code /mcp/sse}
     * fails with 500 "SessionFactory not configured". The native image fixes lazy flags at build
     * time (AOT), so this cannot be toggled at runtime.
     */
    @Bean
    static LazyInitializationExcludeFilter mcpServerEagerInitialization() {
        return LazyInitializationExcludeFilter.forBeanTypes(McpSyncServer.class);
    }

    static SyncToolSpecification toAnnotatedSpecification(ToolCallback callback) {
        SyncToolSpecification spec = McpToolUtils.toSyncToolSpecification(callback);
        McpSchema.Tool tool = spec.tool();
        McpSchema.Tool annotated = McpSchema.Tool.builder()
                .name(tool.name())
                .title(tool.title())
                .description(tool.description())
                .inputSchema(tool.inputSchema())
                .outputSchema(tool.outputSchema())
                .meta(tool.meta())
                .annotations(McpToolAnnotationsPolicy.annotationsFor(tool.name()))
                .build();
        return SyncToolSpecification.builder()
                .tool(annotated)
                .callHandler(spec.callHandler())
                .build();
    }
}
