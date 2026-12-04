package com.koval.trainingplannerbackend.mcp;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Repairs the JSON Schema that Spring AI generates for MCP tool inputs.
 *
 * <p><b>The bug being fixed:</b> {@code JsonSchemaGenerator.generateForMethodInput} builds a wrapper
 * object schema with one property per tool parameter. For a parameter whose type is complex or
 * <em>recursive</em> (e.g. {@link McpWorkoutElementInput}, which nests itself via {@code elements}),
 * the underlying generator emits a {@code $defs} block <em>inside</em> that parameter's sub-schema
 * (at {@code properties.<param>.$defs}) while the corresponding references use document-root pointers
 * ({@code "$ref": "#/$defs/McpWorkoutElementInput"}). Because the document root has no {@code $defs},
 * those pointers resolve to nothing — strict MCP clients reject the tool with an
 * "unresolved $ref / McpWorkoutElementInput non résolu" schema error.
 *
 * <p>{@link #hoistDefs(String)} relocates every nested {@code $defs} entry to a single {@code $defs}
 * object at the document root, so the existing {@code #/$defs/...} references resolve. Schemas that
 * don't contain a nested {@code $defs} are returned unchanged.</p>
 *
 * <p><b>Second bug:</b> for a {@code List<Recursive>} parameter (e.g. {@code createTraining}'s
 * {@code blocks}) the generator inlines the element schema and writes the recursion as
 * {@code "$ref": "#"}, meant relative to the parameter but resolved against the whole tool input, so
 * a nested set's {@code elements} array is validated as the root object and rejected. Such a parameter
 * schema is moved to {@code $defs/<param>Schema} and its {@code "#"} refs re-pointed there.</p>
 */
public final class McpSchemaUtils {

    private static final JsonMapper MAPPER = JsonMapper.builder().build();
    private static final String DEFS = "$defs";

    private McpSchemaUtils() {}

    /**
     * Returns an equivalent schema with all nested {@code $defs} definitions hoisted to the document
     * root. Input that is blank, not a JSON object, or already free of nested {@code $defs} is returned
     * verbatim (modulo re-serialization).
     */
    public static String hoistDefs(String inputSchema) {
        if (inputSchema == null || inputSchema.isBlank()) {
            return inputSchema;
        }
        JsonNode root = MAPPER.readTree(inputSchema);
        if (!root.isObject()) {
            return inputSchema;
        }
        ObjectNode rootObj = (ObjectNode) root;

        ObjectNode rootDefs = rootObj.has(DEFS) && rootObj.get(DEFS).isObject()
                ? (ObjectNode) rootObj.get(DEFS)
                : MAPPER.createObjectNode();

        boolean changed = collectNestedDefs(rootObj, rootDefs, true);
        changed |= anchorSelfRefs(rootObj, rootDefs);
        if (!changed) {
            return inputSchema;
        }

        if (!rootDefs.isEmpty()) {
            rootObj.set(DEFS, rootDefs);
        }
        return MAPPER.writeValueAsString(rootObj);
    }

    /** Moves each parameter whose schema contains {@code "$ref": "#"} into {@code rootDefs}. */
    private static boolean anchorSelfRefs(ObjectNode root, ObjectNode rootDefs) {
        if (!(root.get("properties") instanceof ObjectNode props)) {
            return false;
        }
        boolean changed = false;
        for (String param : new ArrayList<>(props.propertyNames())) {
            JsonNode paramSchema = props.get(param);
            String defName = param + "Schema";
            if (!(paramSchema instanceof ObjectNode obj) || !rewriteSelfRefs(obj, "#/" + DEFS + "/" + defName)) {
                continue;
            }
            rootDefs.set(defName, obj);
            ObjectNode ref = MAPPER.createObjectNode().put("$ref", "#/" + DEFS + "/" + defName);
            if (obj.has("description")) {
                ref.set("description", obj.get("description"));
            }
            props.set(param, ref);
            changed = true;
        }
        return changed;
    }

    private static boolean rewriteSelfRefs(JsonNode node, String target) {
        boolean changed = false;
        if (node instanceof ObjectNode obj) {
            if ("#".equals(obj.path("$ref").asString(null))) {
                obj.put("$ref", target);
                changed = true;
            }
            for (String field : new ArrayList<>(obj.propertyNames())) {
                changed |= rewriteSelfRefs(obj.get(field), target);
            }
        } else if (node instanceof ArrayNode array) {
            for (JsonNode child : array) {
                changed |= rewriteSelfRefs(child, target);
            }
        }
        return changed;
    }

    /**
     * Walks {@code node}, moving every {@code $defs} entry it finds (except the root document's own
     * {@code $defs}) into {@code rootDefs}. Returns whether any nested {@code $defs} was relocated.
     */
    private static boolean collectNestedDefs(JsonNode node, ObjectNode rootDefs, boolean isRoot) {
        boolean changed = false;
        if (node instanceof ObjectNode obj) {
            if (!isRoot && obj.has(DEFS) && obj.get(DEFS).isObject()) {
                ObjectNode nestedDefs = (ObjectNode) obj.remove(DEFS);
                for (Map.Entry<String, JsonNode> def : nestedDefs.properties()) {
                    if (!rootDefs.has(def.getKey())) {
                        rootDefs.set(def.getKey(), def.getValue());
                    }
                }
                changed = true;
            }
            // Snapshot field names: we recurse into a possibly-mutated object.
            List<String> fields = new ArrayList<>(obj.propertyNames());
            for (String field : fields) {
                changed |= collectNestedDefs(obj.get(field), rootDefs, false);
            }
        } else if (node instanceof ArrayNode array) {
            for (JsonNode child : array) {
                changed |= collectNestedDefs(child, rootDefs, false);
            }
        }
        return changed;
    }
}
