package com.koval.trainingplannerbackend.integration.polar;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.UserRepository;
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
    private final PolarActivitySyncService syncService;
    private final UserRepository userRepository;
    private final ObjectMapper objectMapper;

    public PolarWebhookController(PolarWebhookSignatureVerifier signatureVerifier,
                                  PolarActivitySyncService syncService,
                                  UserRepository userRepository,
                                  ObjectMapper objectMapper) {
        this.signatureVerifier = signatureVerifier;
        this.syncService = syncService;
        this.userRepository = userRepository;
        this.objectMapper = objectMapper;
    }

    @PostMapping
    public ResponseEntity<Void> receive(
            @RequestHeader(value = "Polar-Webhook-Event", required = false) String eventHeader,
            @RequestHeader(value = "Polar-Webhook-Signature", required = false) String signature,
            @RequestBody(required = false) byte[] rawBody) {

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
        importFor(polarUserId.asText());
        return ResponseEntity.ok().build();
    }

    private void importFor(String polarUserId) {
        userRepository.findByPolarUserId(polarUserId)
                .ifPresentOrElse(
                        // Off the request thread: the import is several sequential AccessLink calls
                        // and Polar only needs a fast 200 (same hand-off as the Strava webhook).
                        u -> Thread.startVirtualThread(() -> {
                            try {
                                syncService.importNewExercises(u.getId());
                            } catch (RuntimeException e) {
                                log.warn("Polar webhook import failed for user {}: {}", u.getId(), e.getMessage());
                            }
                        }),
                        () -> log.warn("Polar webhook for unknown polarUserId={}", polarUserId));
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
