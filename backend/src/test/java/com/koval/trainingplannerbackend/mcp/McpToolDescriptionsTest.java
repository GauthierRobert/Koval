package com.koval.trainingplannerbackend.mcp;

import org.junit.jupiter.api.Test;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;

import java.lang.reflect.Method;
import java.lang.reflect.Parameter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Tool descriptions are the only documentation external MCP clients get. They routinely point at
 * other tools ("use queryTrainings first"); when a tool is renamed or never existed, the model
 * calls a tool that is not there. This test reads every registered adapter (from
 * {@link McpServerConfig#mcpTools}) and fails when a tool or parameter description names a
 * camelCase identifier that is neither a registered tool, a parameter name, nor an allowlisted
 * field/term, and when a tool description is too short to be useful.
 */
class McpToolDescriptionsTest {

    /** camelCase word; not preceded by a backslash so example text like "...\nW1" is ignored. */
    private static final Pattern CAMEL_CASE = Pattern.compile("(?<!\\\\)\\b[a-z][a-z0-9]*[A-Z][A-Za-z0-9]*\\b");
    private static final int MIN_DESCRIPTION_LENGTH = 40;

    /** Camel-case words that are response fields or domain terms, not tool references. */
    private static final Set<String> ALLOWED_NON_TOOL_WORDS = Set.of(
            // response / payload fields mentioned in descriptions
            "raceId", "goalId", "sessionId", "clubId", "trainingId", "planId", "athleteId",
            "scheduledWorkoutId", "zoneSystemId", "systemId", "clubGroupId", "groupId",
            "durationSeconds", "speedMps", "paceSecondsPerKm", "distanceMeters", "criticalSpeed",
            "allTime", "distanceCategory", "powerTargetPercent", "powerStartPercent",
            "powerEndPercent", "zoneTargets", "elementType", "defaultForSport", "defaultZones",
            "weeklyTss", "sessionCount", "newlyImported", "totalFetched", "skippedDuplicates",
            "skippedErrors", "changePct", "daysUntil");

    @Test
    void descriptions_referenceOnlyRegisteredToolsAndParameters() {
        List<Method> tools = registeredToolMethods();
        Set<String> toolNames = new HashSet<>();
        Set<String> paramNames = new HashSet<>();
        for (Method m : tools) {
            toolNames.add(toolName(m));
            for (Parameter p : m.getParameters()) paramNames.add(p.getName());
            collectRecordComponentNames(m, paramNames);
        }

        Set<String> unknown = new TreeSet<>();
        for (Method m : tools) {
            List<String> texts = new ArrayList<>();
            texts.add(m.getAnnotation(Tool.class).description());
            for (Parameter p : m.getParameters()) {
                ToolParam tp = p.getAnnotation(ToolParam.class);
                if (tp != null) texts.add(tp.description());
            }
            for (String text : texts) {
                Matcher matcher = CAMEL_CASE.matcher(text);
                while (matcher.find()) {
                    String word = matcher.group();
                    if (toolNames.contains(word) || paramNames.contains(word)
                            || ALLOWED_NON_TOOL_WORDS.contains(word)) continue;
                    unknown.add(toolName(m) + " -> " + word);
                }
            }
        }
        assertThat(unknown)
                .as("descriptions mention camelCase names that are not registered MCP tools or parameters "
                        + "(rename the reference, or add a genuine field name to ALLOWED_NON_TOOL_WORDS)")
                .isEmpty();
    }

    @Test
    void everyToolHasANonTrivialDescription() {
        List<String> weak = registeredToolMethods().stream()
                .filter(m -> m.getAnnotation(Tool.class).description().strip().length() < MIN_DESCRIPTION_LENGTH)
                .map(McpToolDescriptionsTest::toolName)
                .toList();
        assertThat(weak).as("tools with a missing or one-line description").isEmpty();
    }

    @Test
    void everyToolHasAnnotationHints_readsAreReadOnly_deletesAreDestructive() {
        for (Method m : registeredToolMethods()) {
            String name = toolName(m);
            var hints = McpToolAnnotationsPolicy.annotationsFor(name); // throws on an unclassified verb
            if (name.startsWith("get") || name.startsWith("list")) {
                assertThat(hints.readOnlyHint()).as(name).isTrue();
                assertThat(hints.destructiveHint()).as(name).isFalse();
            }
            if (name.startsWith("delete")) {
                assertThat(hints.destructiveHint()).as(name).isTrue();
                assertThat(hints.readOnlyHint()).as(name).isFalse();
            }
        }
    }

    @Test
    void toolNamesAreUnique() {
        List<String> names = registeredToolMethods().stream().map(McpToolDescriptionsTest::toolName).toList();
        assertThat(names).doesNotHaveDuplicates();
    }

    /** Parameter types that are records (e.g. workout element inputs) document their own fields. */
    private static void collectRecordComponentNames(Method m, Set<String> names) {
        for (Class<?> type : m.getParameterTypes()) {
            if (type.isRecord()) {
                Arrays.stream(type.getRecordComponents()).forEach(c -> names.add(c.getName()));
            }
        }
        for (Class<?> nested : List.of(McpWorkoutElementInput.class, McpTrainingInput.class)) {
            if (nested.isRecord()) {
                Arrays.stream(nested.getRecordComponents()).forEach(c -> names.add(c.getName()));
            }
        }
    }

    static String toolName(Method m) {
        String name = m.getAnnotation(Tool.class).name();
        return name == null || name.isBlank() ? m.getName() : name;
    }

    static List<Method> registeredToolMethods() {
        Method mcpTools = Arrays.stream(McpServerConfig.class.getDeclaredMethods())
                .filter(m -> m.getName().equals("mcpTools"))
                .findFirst()
                .orElseThrow(() -> new AssertionError("McpServerConfig.mcpTools method not found"));
        List<Class<?>> adapters = Arrays.stream(mcpTools.getParameterTypes())
                .filter(p -> p.getSimpleName().startsWith("Mcp") && p.getSimpleName().endsWith("Tools"))
                .toList();
        assertThat(adapters).isNotEmpty();
        return adapters.stream()
                .flatMap(a -> Arrays.stream(a.getDeclaredMethods()))
                .filter(m -> m.isAnnotationPresent(Tool.class))
                .toList();
    }
}
