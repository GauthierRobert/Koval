package com.koval.trainingplannerbackend.integration.nolio.webhook;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.IOException;

/**
 * Nolio API v2 webhook envelope: {@code {"id": "evt_...", "type": "real.training.created",
 * "created": 1759744800, "data": {"object": {...}, "context": {...}}}}. {@code data.object}
 * is the object as the API returns it on GET; on deletions it is
 * {@code {"id": "...", "is_deleted": true}}. The test delivery is the {@code ping} type.
 */
public record NolioWebhookEvent(String id, String type, JsonNode object, JsonNode context) {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    /** Parses a raw body; null when it is not a JSON object carrying a type. */
    static NolioWebhookEvent parse(byte[] body) {
        if (body == null || body.length == 0) return null;
        try {
            JsonNode root = MAPPER.readTree(body);
            if (root == null || !root.isObject() || !root.hasNonNull("type")) return null;
            JsonNode data = root.path("data");
            return new NolioWebhookEvent(
                    root.path("id").asText(null),
                    root.get("type").asText(),
                    data.path("object"),
                    data.path("context"));
        } catch (IOException e) {
            return null;
        }
    }

    boolean isDeletion() {
        return type.endsWith(".deleted") || object.path("is_deleted").asBoolean(false);
    }

    /** The id of {@code data.object}, e.g. {@code trn_...} or {@code ptrn_...}. */
    String objectId() {
        return object.path("id").asText(null);
    }
}
