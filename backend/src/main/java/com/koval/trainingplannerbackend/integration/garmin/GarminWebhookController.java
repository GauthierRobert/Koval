package com.koval.trainingplannerbackend.integration.garmin;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.integration.webhook.InboundWebhookStore;
import com.koval.trainingplannerbackend.integration.webhook.WebhookPayloads;
import com.koval.trainingplannerbackend.integration.webhook.WebhookRateLimiter;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Receives Garmin Connect push notifications (Activity API feeds, deregistrations, permission
 * changes). Configure the same URL for every feed in the Garmin Developer Portal endpoint
 * configuration. Unauthenticated in SecurityConfig.
 *
 * <p>Garmin does not sign notifications. When {@code garmin.webhook-token} is set, the URL must
 * carry it as {@code ?token=...} (register {@code <backend>/api/integration/garmin/webhook?token=<value>}
 * in the portal) or the notification is rejected with 401. Notifications only carry ids and
 * Garmin URLs; file downloads are restricted to Garmin's host (see {@link GarminApiClient}).
 *
 * <p>Garmin expects a 200 quickly: each feed entry is stored as its own webhook event and
 * processed asynchronously with retries ({@link GarminWebhookHandler}).
 */
@RestController
@RequestMapping("/api/integration/garmin/webhook")
public class GarminWebhookController {

    private static final Logger log = LoggerFactory.getLogger(GarminWebhookController.class);

    private final InboundWebhookStore webhookStore;
    private final WebhookRateLimiter rateLimiter;
    private final ObjectMapper objectMapper;
    private final byte[] token;
    private final AtomicBoolean unauthenticatedWarningLogged = new AtomicBoolean(false);

    public GarminWebhookController(InboundWebhookStore webhookStore,
                                   WebhookRateLimiter rateLimiter,
                                   ObjectMapper objectMapper,
                                   @Value("${garmin.webhook-token:}") String token) {
        this.webhookStore = webhookStore;
        this.rateLimiter = rateLimiter;
        this.objectMapper = objectMapper;
        this.token = token == null || token.isBlank() ? null : token.getBytes(StandardCharsets.UTF_8);
    }

    @PostMapping
    public ResponseEntity<Void> receive(@RequestParam(value = "token", required = false) String receivedToken,
                                        @RequestBody(required = false) byte[] body,
                                        HttpServletRequest request) {
        rateLimiter.check(GarminWebhookHandler.PROVIDER, request);
        if (token != null) {
            byte[] received = receivedToken == null ? new byte[0] : receivedToken.getBytes(StandardCharsets.UTF_8);
            if (!MessageDigest.isEqual(token, received)) {
                log.warn("Garmin webhook rejected: missing or invalid token");
                return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
            }
        } else if (unauthenticatedWarningLogged.compareAndSet(false, true)) {
            log.warn("GARMIN_WEBHOOK_TOKEN is not configured — Garmin notifications are accepted "
                    + "without a URL token");
        }

        JsonNode payload = parse(body);
        if (payload == null) return ResponseEntity.badRequest().build();

        List<InboundWebhookStore.Event> events = new ArrayList<>();
        for (String feed : GarminNotificationService.FEEDS) {
            JsonNode entries = payload.get(feed);
            if (entries == null || !entries.isArray()) continue;
            for (JsonNode entry : entries) {
                String stored = entry.toString();
                events.add(new InboundWebhookStore.Event(GarminWebhookHandler.PROVIDER, feed,
                        feed + ":" + WebhookPayloads.sha256(stored), stored));
            }
        }
        if (!events.isEmpty()) webhookStore.acceptAll(events);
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
}
