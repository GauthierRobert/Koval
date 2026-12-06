package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import io.modelcontextprotocol.server.McpSyncServer;
import io.modelcontextprotocol.spec.McpSchema;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The tools are registered as annotated SyncToolSpecifications (not a ToolCallbackProvider):
 * checks the running MCP server publishes every adapter tool exactly once, with its hints.
 */
class McpServerWiringIntegrationTest extends BaseIntegrationTest {

    @Autowired
    private McpSyncServer mcpServer;

    @Test
    void listTools_givenAdapters_publishesEveryToolOnceWithAnnotations() {
        List<McpSchema.Tool> tools = mcpServer.listTools();
        List<String> expected = McpToolDescriptionsTest.registeredToolMethods().stream()
                .map(McpToolDescriptionsTest::toolName).toList();

        assertThat(tools).extracting(McpSchema.Tool::name).containsExactlyInAnyOrderElementsOf(expected);
        assertThat(tools).allSatisfy(t -> assertThat(t.annotations()).as(t.name()).isNotNull());

        Map<String, McpSchema.Tool> byName = tools.stream()
                .collect(Collectors.toMap(McpSchema.Tool::name, Function.identity()));
        assertThat(byName.get("getSchedule").annotations().readOnlyHint()).isTrue();
        assertThat(byName.get("deleteTraining").annotations().destructiveHint()).isTrue();
        assertThat(byName.get("createTraining").annotations().destructiveHint()).isFalse();
        assertThat(byName.get("createTraining").annotations().readOnlyHint()).isFalse();
        assertThat(byName.get("syncActivities").annotations().openWorldHint()).isTrue();
    }
}
