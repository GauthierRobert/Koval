package com.koval.trainingplannerbackend.integration.polar;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.integration.webhook.InboundWebhookStore;
import com.koval.trainingplannerbackend.integration.webhook.WebhookPayloads;
import com.koval.trainingplannerbackend.integration.webhook.WebhookRateLimiter;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;

/**
 * Polar AccessLink webhook receiver. Unauthenticated in SecurityConfig; every event except
 * {@code PING} must carry a valid {@code Polar-Webhook-Signature} (HMAC-SHA256 of the raw body).
 *
 * <p>{@code PING} is acknowledged without a signature check: Polar sends it to validate the URL
 * while the webhook is being created, before the signature secret is known, and it triggers no
 * processing. An unconfigured secret rejects all other events (401) rather than accepting them.
 *
 * <p>Payload example: {@code {"event":"EXERCISE","user_id":12345,"entity_id":"...","url":"..."}}.
 */
@RestController
@RequestMapping("/api/integration/polar/webhook")
public class PolarWebhookController {

    private static final Logger log = LoggerFactory.getLogger(PolarWebhookController.class);

    private final PolarWebhookSignatureVerifier signatureVerifier;
    private final InboundWebhookStore webhookStore;
    private final WebhookRateLimiter rateLimiter;
    private final ObjectMapper objectMapper;

    public PolarWebhookController(PolarWebhookSignatureVerifier signatureVerifier,
                                  InboundWebhookStore webhookStore,
                                  WebhookRateLimiter rateLimiter,
                                  ObjectMapper objectMapper) {
        this.signatureVerifier = signatureVerifier;
        this.webhookStore = webhookStore;
        this.rateLimiter = rateLimiter;
        this.objectMapper = objectMapper;
    }

    @PostMapping
    public ResponseEntity<Void> receive(
            @RequestHeader(value = "Polar-Webhook-Event", required = false) String eventHeader,
            @RequestHeader(value = "Polar-Webhook-Signature", required = false) String signature,
            @RequestBody(required = false) byte[] rawBody,
            HttpServletRequest request) {

        rateLimiter.check(PolarWebhookHandler.PROVIDER, request);
        byte[] body = rawBody != null ? rawBody : new byte[0];
        JsonNode payload = parse(body);
        if (payload == null) {
            return ResponseEntity.badRequest().build();
        }
        String event = payload.path("event").asText(eventHeader != null ? eventHeader : "");

        if ("PING".equalsIgnoreCase(event)) {
            log.info("Polar webhook PING received");
            return ResponseEntity.ok().build();
        }
        if (!signatureVerifier.isConfigured()) {
            log.warn("Polar webhook event {} received but POLAR_WEBHOOK_SECRET is not configured — rejecting", event);
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        if (!signatureVerifier.isValid(body, signature)) {
            log.warn("Polar webhook event {} rejected: missing or invalid signature", event);
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        if (!"EXERCISE".equalsIgnoreCase(event)) {
            return ResponseEntity.ok().build();
        }

        JsonNode polarUserId = payload.get("user_id");
        if (polarUserId == null || polarUserId.isNull()) {
            return ResponseEntity.ok().build();
        }
        // Stored, then imported off the request thread with retries (PolarWebhookHandler): the
        // import is several sequential AccessLink calls and Polar only needs a fast 200.
        String stored = payload.toString();
        String entityId = payload.path("entity_id").asText("");
        String dedupeKey = entityId.isEmpty()
                ? WebhookPayloads.sha256(stored)
                : "EXERCISE:" + polarUserId.asText() + ":" + entityId;
        webhookStore.accept(new InboundWebhookStore.Event(PolarWebhookHandler.PROVIDER, "EXERCISE", dedupeKey, stored));
        return ResponseEntity.ok().build();
    }

    private JsonNode parse(byte[] body) {
        if (body.length == 0) {
            return objectMapper.createObjectNode();
        }
        try {
            JsonNode node = objectMapper.readTree(body);
            return node != null && node.isObject() ? node : null;
        } catch (IOException e) {
            log.warn("Polar webhook with unparseable body rejected");
            return null;
        }
    }
}
