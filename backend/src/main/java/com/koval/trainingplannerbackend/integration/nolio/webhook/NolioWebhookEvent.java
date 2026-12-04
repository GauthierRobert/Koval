package com.koval.trainingplannerbackend.integration.nolio.webhook;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.IOException;

/**
 * Nolio API v2 webhook envelope: {@code {"id": "evt_...", "type": "real.training.created",
 * "created": 1759744800, "data": {"object": {...}, "context": {...}}}}. {@code data.object}
 * is the object as the API returns it on GET; on deletions it is
 * {@code {"id": "...", "is_deleted": true}}. The test delivery is the {@code ping} type.
 *
 * {@code ownerUserId} is set when the event came through a user's own app: whoever holds that
 * app's signing secret can sign any payload, so such an event may only change that Koval user's
 * data. Null for Koval's shared app, whose events may concern any linked user.
 */
public record NolioWebhookEvent(String id, String type, JsonNode object, JsonNode context, String ownerUserId) {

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
                    data.path("context"),
                    null);
        } catch (IOException e) {
            return null;
        }
    }

    /** The same event, restricted to the Koval user who owns the personal app it came through. */
    NolioWebhookEvent ownedBy(String userId) {
        return new NolioWebhookEvent(id, type, object, context, userId);
    }

    /** Whether this event may change data of the Koval user {@code userId}. */
    boolean concerns(String userId) {
        return ownerUserId == null || ownerUserId.equals(userId);
    }

    /** Retry-dedup key: event ids are only known to be unique per app. */
    String dedupKey() {
        return id == null ? null : (ownerUserId == null ? "" : ownerUserId) + ":" + id;
    }

    boolean isDeletion() {
        return type.endsWith(".deleted") || object.path("is_deleted").asBoolean(false);
    }

    /** The id of {@code data.object}, e.g. {@code trn_...} or {@code ptrn_...}. */
    String objectId() {
        return object.path("id").asText(null);
    }
}
