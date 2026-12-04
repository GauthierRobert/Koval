package com.koval.trainingplannerbackend.mcp;

import org.junit.jupiter.api.Test;
import org.springframework.ai.util.json.schema.JsonSchemaGenerator;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.lang.reflect.Method;
import java.util.HashSet;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Locks the JSON Schema {@code required} arrays generated for the {@code createTraining} and
 * {@code updateTraining} MCP tools.
 *
 * <p>The bug this guards against: Spring AI's {@link JsonSchemaGenerator} treats every property as
 * required by default, which marked all 18 fields of {@link McpWorkoutElementInput} required (a
 * leaf/set element only ever populates a subset) and over-constrained the top-level training input.
 * Strict MCP clients / structured-output providers reject or junk-fill such calls. The fix annotates
 * the conditional fields {@code @JsonProperty(required = false)}; this test asserts the resulting
 * schema so it can't regress (notably across the Spring AI 2.0 GA upgrade).</p>
 *
 * <p>This exercises the exact code path the MCP server uses to publish a tool's {@code inputSchema}
 * ({@link JsonSchemaGenerator#generateForMethodInput}), so it stays faithful without booting Spring.</p>
 */
class McpTrainingSchemaTest {

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    @Test
    void createTrainingSchema_marksOnlyTitleSportTypeAndBlocksRequired() throws Exception {
        JsonNode root = schema(createTraining());

        // Flat parameters: a small model can't mis-nest a {"create": {...}} wrapper any more.
        assertThat(requiredOf(root)).containsExactlyInAnyOrder("title", "sportType", "blocks");
        assertThat(root.get("properties").has("create")).isFalse();
    }

    @Test
    void updateTrainingSchema_requiresOnlyTrainingId() throws Exception {
        JsonNode root = schema(McpTrainingTools.class.getMethod("updateTraining",
                String.class, String.class, String.class, String.class, java.util.List.class, String.class));

        assertThat(requiredOf(root)).containsExactly("trainingId");
    }

    @Test
    void workoutElementSchema_hasNoRequiredFields() throws Exception {
        JsonNode workoutElement = workoutElementNode(schema(createTraining()));

        // A workout element is either a leaf block or a set, so no field is always required:
        // the polymorphism means the required array must be empty (victools omits it entirely).
        assertThat(requiredOf(workoutElement)).isEmpty();
    }

    @Test
    void schemaStillCarriesFieldDescriptions() throws Exception {
        JsonNode root = schema(createTraining());

        assertThat(root.get("properties").get("title").get("description").asString())
                .isNotBlank();
        JsonNode workoutElement = workoutElementNode(root);
        assertThat(workoutElement.get("properties").get("type").get("description").asString())
                .isNotBlank();
    }

    static Method createTraining() throws NoSuchMethodException {
        return McpTrainingTools.class.getMethod("createTraining", String.class, String.class,
                java.util.List.class, String.class, String.class, String.class, java.util.List.class);
    }

    private static JsonNode schema(Method method) {
        return MAPPER.readTree(JsonSchemaGenerator.generateForMethodInput(method));
    }

    /** The workout element schema: the generator inlines it as the items of the blocks array. */
    private static JsonNode workoutElementNode(JsonNode root) {
        JsonNode items = root.path("properties").path("blocks").path("items");
        assertThat(items.path("properties").has("elements")).as("blocks.items is the element schema").isTrue();
        return items;
    }

    private static Set<String> requiredOf(JsonNode objectSchema) {
        Set<String> required = new HashSet<>();
        JsonNode requiredArray = objectSchema.get("required");
        if (requiredArray != null) {
            requiredArray.forEach(node -> required.add(node.asString()));
        }
        return required;
    }
}
