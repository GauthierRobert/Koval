package com.koval.trainingplannerbackend.mcp;

import io.modelcontextprotocol.json.schema.JsonSchemaValidator.ValidationResponse;
import io.modelcontextprotocol.json.schema.jackson3.DefaultJsonSchemaValidator;
import org.junit.jupiter.api.Test;
import org.springframework.ai.util.json.schema.JsonSchemaGenerator;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

import java.lang.reflect.Method;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Verifies {@link McpSchemaUtils#hoistDefs} repairs tool input schemas whose {@code $defs} sit under a
 * parameter instead of the document root, so recursive {@code #/$defs/...} references resolve.
 *
 * <p>This guards the production bug where the MCP server's input validator
 * ({@code io.modelcontextprotocol.util.ToolInputValidator} →
 * {@code DefaultJsonSchemaValidator}) failed with
 * {@code InvalidSchemaRefException: Reference /$defs/McpWorkoutElementInput cannot be resolved}
 * because Spring AI (up to 2.0) emitted {@code $defs} nested under the parameter. Spring AI 2.1 emits
 * them at the root, which {@link #generatedSchema_keepsDefsAtRootAndPassesTheMcpValidator} locks in;
 * the nested shape is kept here as a fixture so {@code hoistDefs} stays covered.</p>
 */
class McpSchemaUtilsTest {

    private static final JsonMapper MAPPER = JsonMapper.builder().build();
    private static final DefaultJsonSchemaValidator VALIDATOR = new DefaultJsonSchemaValidator();

    /** A valid createTraining argument payload — a warmup leaf plus a 5x interval set. */
    private static final String ARGS = """
            {
              "create": {
                "sportType": "CYCLING",
                "title": "VO2max 5x3",
                "blocks": [
                  { "type": "WARMUP", "durationSeconds": 600, "label": "Warmup", "intensityTarget": 60 },
                  { "repetitions": 5, "restDurationSeconds": 180, "restIntensity": 60,
                    "elements": [
                      { "type": "INTERVAL", "durationSeconds": 180, "label": "VO2", "intensityTarget": 115 }
                    ] }
                ]
              }
            }
            """;

    @Test
    void generatedSchema_keepsDefsAtRootAndPassesTheMcpValidator() throws Exception {
        String schema = generatedCreateTrainingSchema();
        JsonNode root = MAPPER.readTree(schema);

        assertThat(root.path("$defs").has("McpWorkoutElementInput")).isTrue();
        assertThat(root.path("properties").path("create").path("$defs").isMissingNode()).isTrue();
        ValidationResponse response = VALIDATOR.validate(schemaMap(schema), argsMap());
        assertThat(response.valid())
                .as("generated schema should validate a well-formed payload; error=%s", response.errorMessage())
                .isTrue();
    }

    @Test
    void nestedDefsSchema_failsTheMcpValidator() {
        boolean failed;
        try {
            ValidationResponse response = VALIDATOR.validate(schemaMap(nestedDefsSchema()), argsMap());
            failed = !response.valid();
        } catch (RuntimeException e) {
            // The unresolved $ref surfaces as a thrown InvalidSchemaRefException in production.
            failed = true;
        }
        assertThat(failed)
                .as("schema with nested $defs must not validate (this is the reported bug)")
                .isTrue();
    }

    @Test
    void hoistDefs_movesNestedDefsToDocumentRoot() {
        JsonNode root = MAPPER.readTree(McpSchemaUtils.hoistDefs(nestedDefsSchema()));

        assertThat(root.path("$defs").has("McpWorkoutElementInput")).isTrue();
        assertThat(root.path("properties").path("create").path("$defs").isMissingNode()).isTrue();
    }

    @Test
    void hoistedSchema_passesTheMcpValidator() {
        ValidationResponse response =
                VALIDATOR.validate(schemaMap(McpSchemaUtils.hoistDefs(nestedDefsSchema())), argsMap());

        assertThat(response.valid())
                .as("hoisted schema should validate a well-formed payload; error=%s", response.errorMessage())
                .isTrue();
    }

    @Test
    void hoistDefs_leavesRootDefsSchemaUnchanged() throws Exception {
        String schema = generatedCreateTrainingSchema();

        assertThat(McpSchemaUtils.hoistDefs(schema)).isEqualTo(schema);
    }

    private static String generatedCreateTrainingSchema() throws NoSuchMethodException {
        Method m = McpTrainingTools.class.getMethod("createTraining", McpTrainingInput.class);
        return JsonSchemaGenerator.generateForMethodInput(m);
    }

    /** The generated createTraining schema reshaped the way Spring AI up to 2.0 emitted it. */
    private static String nestedDefsSchema() {
        try {
            ObjectNode root = (ObjectNode) MAPPER.readTree(generatedCreateTrainingSchema());
            JsonNode defs = root.remove("$defs");
            ((ObjectNode) root.path("properties").path("create")).set("$defs", defs);
            return MAPPER.writeValueAsString(root);
        } catch (NoSuchMethodException e) {
            throw new IllegalStateException(e);
        }
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> schemaMap(String schema) {
        return MAPPER.readValue(schema, Map.class);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> argsMap() {
        return MAPPER.readValue(ARGS, Map.class);
    }
}
