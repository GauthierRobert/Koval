package com.koval.trainingplannerbackend.mcp;

import org.junit.jupiter.api.Test;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.ai.util.json.schema.JsonSchemaGenerator;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.lang.reflect.Method;
import java.lang.reflect.Parameter;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Every MCP tool parameter documented as optional ("null = unchanged", "Optional ...", "omit",
 * "defaults to ...") must be left out of the published {@code required} array.
 *
 * <p>The MCP server validates {@code tools/call} arguments against the tool's {@code inputSchema}
 * and drops null values before doing so. A parameter that the description calls optional but that
 * {@code @ToolParam} leaves at its default {@code required = true} therefore makes the call fail
 * unless the model invents a value for it (e.g. {@code updateProfile} could not change the FTP
 * alone, {@code scheduleTraining} rejected calls without notes).</p>
 */
class McpOptionalParamsSchemaTest {

    private static final JsonMapper MAPPER = JsonMapper.builder().build();
    private static final Pattern OPTIONAL_WORDING = Pattern.compile(
            "\\bnull\\b|\\boptional\\b|\\bomit|\\bdefaults? (to|\\d)|\\(default ");

    private static final List<Class<?>> ADAPTERS = List.of(
            McpTrainingTools.class, McpSchedulingTools.class, McpHistoryTools.class, McpCoachTools.class,
            McpZoneTools.class, McpPlanTools.class, McpGoalTools.class, McpClubTools.class,
            McpRaceTools.class, McpProfileTools.class, McpContextTools.class, McpEffectivenessTools.class,
            McpRunningTools.class, McpNotationTools.class, McpIntegrationTools.class, McpWellnessTools.class,
            McpPacingTools.class);

    @Test
    void parametersDocumentedAsOptionalAreNotRequired() throws Exception {
        List<String> offenders = new ArrayList<>();
        for (Class<?> adapter : ADAPTERS) {
            for (Method method : adapter.getDeclaredMethods()) {
                if (!method.isAnnotationPresent(Tool.class)) continue;
                Set<String> required = requiredOf(method);
                for (Parameter p : method.getParameters()) {
                    ToolParam tp = p.getAnnotation(ToolParam.class);
                    if (tp == null) continue;
                    String desc = tp.description().toLowerCase(Locale.ROOT);
                    if (OPTIONAL_WORDING.matcher(desc).find() && required.contains(p.getName())) {
                        offenders.add(adapter.getSimpleName() + "." + method.getName() + "(" + p.getName() + ")");
                    }
                }
            }
        }
        assertThat(offenders).as("optional params published as required").isEmpty();
    }

    @Test
    void createZoneSystem_zoneDescriptionIsOptional() throws Exception {
        Method create = java.util.Arrays.stream(McpZoneTools.class.getDeclaredMethods())
                .filter(m -> m.getName().equals("createZoneSystem")).findFirst().orElseThrow();
        JsonNode schema = MAPPER.readTree(JsonSchemaGenerator.generateForMethodInput(create));
        JsonNode zone = schema.get("properties").get("zones").get("items");
        if (zone.has("$ref")) {
            String ref = zone.get("$ref").asString();
            zone = schema.get("$defs").get(ref.substring(ref.lastIndexOf('/') + 1));
        }
        Set<String> required = new HashSet<>();
        if (zone.get("required") != null) zone.get("required").forEach(n -> required.add(n.asString()));

        assertThat(required).containsExactlyInAnyOrder("label", "low", "high");
        assertThat(requiredOf(create)).doesNotContain("referenceUnit");
    }

    private static Set<String> requiredOf(Method method) throws Exception {
        JsonNode schema = MAPPER.readTree(JsonSchemaGenerator.generateForMethodInput(method));
        Set<String> names = new HashSet<>();
        JsonNode req = schema.get("required");
        if (req != null) req.forEach(n -> names.add(n.asString()));
        return names;
    }
}
