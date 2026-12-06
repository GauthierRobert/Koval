package com.koval.trainingplannerbackend.integration.strava;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.integration.strava.StravaWebhookSubscriptionService.StravaSubscriptionException;
import com.koval.trainingplannerbackend.integration.webhook.InboundWebhookStore;
import com.koval.trainingplannerbackend.integration.webhook.WebhookPayloads;
import com.koval.trainingplannerbackend.integration.webhook.WebhookRateLimiter;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.util.Map;

/**
 * Handles Strava webhook subscription validation and event reception.
 * Both endpoints are unauthenticated (permitted in SecurityConfig).
 */
@RestController
@RequestMapping("/api/integration/strava/webhook")
public class StravaWebhookController {

    private static final Logger log = LoggerFactory.getLogger(StravaWebhookController.class);

    private final InboundWebhookStore webhookStore;
    private final WebhookRateLimiter rateLimiter;
    private final ObjectMapper objectMapper;
    private final StravaWebhookSubscriptionService subscriptionService;
    private final String verifyToken;
    private final String adminSecret;

    public StravaWebhookController(InboundWebhookStore webhookStore,
                                   WebhookRateLimiter rateLimiter,
                                   ObjectMapper objectMapper,
                                   StravaWebhookSubscriptionService subscriptionService,
                                   @Value("${strava.webhook-verify-token:strava-webhook-verify}") String verifyToken,
                                   @Value("${admin.secret}") String adminSecret) {
        this.webhookStore = webhookStore;
        this.rateLimiter = rateLimiter;
        this.objectMapper = objectMapper;
        this.subscriptionService = subscriptionService;
        this.verifyToken = verifyToken;
        this.adminSecret = adminSecret;
    }

    /**
     * Strava subscription validation callback.
     * Strava sends a GET with hub.mode, hub.verify_token, and hub.challenge.
     * We must echo hub.challenge back if the verify_token matches.
     */
    @GetMapping
    public ResponseEntity<Map<String, String>> validateSubscription(
            @RequestParam("hub.mode") String mode,
            @RequestParam("hub.verify_token") String token,
            @RequestParam("hub.challenge") String challenge) {

        if (!"subscribe".equals(mode) || !verifyToken.equals(token)) {
            log.warn("Strava webhook validation failed: mode={}, token mismatch={}", mode, !verifyToken.equals(token));
            return ResponseEntity.status(403).build();
        }

        log.info("Strava webhook subscription validated");
        return ResponseEntity.ok(Map.of("hub.challenge", challenge));
    }

    /**
     * Receives Strava webhook events (activity create/update/delete, athlete deauthorization).
     * Strava needs a 200 within 2 seconds: the event is stored and processed asynchronously,
     * with retries (see {@code InboundWebhookStore}).
     */
    @PostMapping
    public ResponseEntity<Void> receiveEvent(@RequestBody(required = false) byte[] body,
                                             HttpServletRequest request) {
        rateLimiter.check(StravaWebhookHandler.PROVIDER, request);
        JsonNode event = parse(body);
        if (event == null) {
            return ResponseEntity.badRequest().build();
        }
        if (!StravaWebhookHandler.isSupported(event)) {
            log.debug("Ignoring Strava webhook event {}:{}",
                    event.path("object_type").asText(), event.path("aspect_type").asText());
            return ResponseEntity.ok().build();
        }
        String objectId = StravaWebhookHandler.idText(event.path("object_id"));
        String ownerId = StravaWebhookHandler.idText(event.path("owner_id"));
        if (objectId == null || ownerId == null) {
            log.warn("Strava webhook event missing object_id or owner_id");
            return ResponseEntity.ok().build();
        }

        String payload = event.toString();
        String type = event.path("object_type").asText() + ":" + event.path("aspect_type").asText();
        String eventTime = event.path("event_time").asText("");
        String dedupeKey = eventTime.isEmpty()
                ? WebhookPayloads.sha256(payload)
                : type + ":" + objectId + ":" + eventTime;
        webhookStore.accept(new InboundWebhookStore.Event(StravaWebhookHandler.PROVIDER, type, dedupeKey, payload));
        return ResponseEntity.ok().build();
    }

    private JsonNode parse(byte[] body) {
        if (body == null || body.length == 0) return null;
        try {
            JsonNode node = objectMapper.readTree(body);
            return node != null && node.isObject() ? node : null;
        } catch (IOException e) {
            return null;
        }
    }

    /** POST /api/integration/strava/webhook/subscribe — register the webhook with Strava. Call once per environment. */
    @PostMapping("/subscribe")
    public ResponseEntity<?> subscribe(@RequestHeader("X-Admin-Secret") String secret) {
        if (!isAdminSecret(secret)) {
            return ResponseEntity.status(403).build();
        }
        try {
            StravaWebhookSubscriptionService.SubscriptionResult result = subscriptionService.createSubscription();
            log.info("Strava webhook subscription registered: id={}", result.id());
            return ResponseEntity.ok(Map.of("id", result.id(), "callbackUrl", result.callbackUrl()));
        } catch (StravaSubscriptionException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    /** Constant-time comparison so the admin secret cannot be recovered through response timing. */
    private boolean isAdminSecret(String candidate) {
        if (candidate == null || adminSecret == null || adminSecret.isEmpty()) return false;
        return java.security.MessageDigest.isEqual(
                adminSecret.getBytes(java.nio.charset.StandardCharsets.UTF_8),
                candidate.getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }

    /** GET /api/integration/strava/webhook/subscribe — view the current subscription. */
    @GetMapping("/subscribe")
    public ResponseEntity<?> viewSubscription(@RequestHeader("X-Admin-Secret") String secret) {
        if (!isAdminSecret(secret)) {
            return ResponseEntity.status(403).build();
        }
        try {
            return ResponseEntity.ok(subscriptionService.viewSubscription());
        } catch (StravaSubscriptionException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }
}
