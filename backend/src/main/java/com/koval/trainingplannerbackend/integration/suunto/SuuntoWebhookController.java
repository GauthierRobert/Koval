package com.koval.trainingplannerbackend.integration.suunto;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.integration.webhook.InboundWebhookStore;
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
import java.util.regex.Pattern;

/**
 * Receives Suunto workout notifications. The callback URL is configured statically in the
 * Suunto API zone app profile (no subscribe API); Suunto POSTs {@code username} (the Suunto
 * account id we store as {@code suuntoUserId}) and {@code workoutid} for each newly synced
 * workout. Unauthenticated in SecurityConfig.
 *
 * <p>Every notification must carry a valid {@code X-HMAC-SHA256-Signature} (HMAC-SHA256 of the
 * raw body) or it is rejected with 401; without {@code suunto.webhook-secret} all are rejected.
 * The ids are read from the signed JSON body only: query parameters are not covered by the
 * signature, so a captured notification could otherwise be replayed with other ids.
 */
@RestController
@RequestMapping("/api/integration/suunto/webhook")
public class SuuntoWebhookController {

    private static final Logger log = LoggerFactory.getLogger(SuuntoWebhookController.class);
    private static final Pattern USERNAME = Pattern.compile("^[A-Za-z0-9_.@-]{1,128}$");

    private final InboundWebhookStore webhookStore;
    private final WebhookRateLimiter rateLimiter;
    private final SuuntoWebhookSignatureVerifier signatureVerifier;
    private final ObjectMapper objectMapper;

    public SuuntoWebhookController(InboundWebhookStore webhookStore,
                                   WebhookRateLimiter rateLimiter,
                                   SuuntoWebhookSignatureVerifier signatureVerifier,
                                   ObjectMapper objectMapper) {
        this.webhookStore = webhookStore;
        this.rateLimiter = rateLimiter;
        this.signatureVerifier = signatureVerifier;
        this.objectMapper = objectMapper;
    }

    /**
     * Stores the notification, acks, and imports asynchronously with retries
     * ({@link SuuntoWebhookHandler}).
     */
    @PostMapping
    public ResponseEntity<Void> receive(
            @RequestHeader(value = SuuntoWebhookSignatureVerifier.SIGNATURE_HEADER, required = false) String signature,
            @RequestBody(required = false) byte[] rawBody,
            HttpServletRequest request) {

        rateLimiter.check(SuuntoWebhookHandler.PROVIDER, request);
        byte[] body = rawBody != null ? rawBody : new byte[0];
        if (!signatureVerifier.isConfigured()) {
            log.warn("Suunto webhook received but SUUNTO_WEBHOOK_SECRET is not configured — rejecting");
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        if (!signatureVerifier.isValid(body, signature)) {
            log.warn("Suunto webhook rejected: missing or invalid signature");
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }

        JsonNode json = parse(body);
        String username = text(json, "username");
        String workoutId = text(json, "workoutid");

        if (username == null || workoutId == null) {
            log.warn("Suunto webhook missing username or workoutid");
            return ResponseEntity.ok().build();
        }
        if (!USERNAME.matcher(username).matches() || !SuuntoApiClient.isValidResourceId(workoutId)) {
            log.warn("Suunto webhook rejected: malformed username or workoutid");
            return ResponseEntity.badRequest().build();
        }

        String payload = objectMapper.createObjectNode()
                .put("username", username)
                .put("workoutid", workoutId)
                .toString();
        webhookStore.accept(new InboundWebhookStore.Event(SuuntoWebhookHandler.PROVIDER, "workout",
                username + ":" + workoutId, payload));
        return ResponseEntity.ok().build();
    }

    private JsonNode parse(byte[] body) {
        if (body.length == 0) return null;
        try {
            return objectMapper.readTree(body);
        } catch (IOException e) {
            return null;
        }
    }

    private static String text(JsonNode body, String key) {
        if (body != null && body.hasNonNull(key)) {
            String value = body.get(key).asText();
            if (!value.isBlank()) return value;
        }
        return null;
    }
}
