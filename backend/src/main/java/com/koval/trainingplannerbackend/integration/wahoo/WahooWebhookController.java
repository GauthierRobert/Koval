package com.koval.trainingplannerbackend.integration.wahoo;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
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
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;

/**
 * Receives Wahoo webhooks ({@code {"event_type":"workout_summary","webhook_token":...,
 * "user":{"id":...},"workout_summary":{..., "file":{"url"}, "workout":{...}}}}). The URL and the
 * token are set on the app in the Wahoo developer portal; Wahoo does not sign requests, so a body
 * without the configured {@code webhook_token} gets 401. Unauthenticated in SecurityConfig.
 * Wahoo retries anything but 200 (after 30 min, 4 h, 24 h and 72 h).
 *
 * <p>The event is stored without the token and imported asynchronously, with retries
 * ({@link WahooWebhookHandler}).
 */
@RestController
@RequestMapping("/api/integration/wahoo/webhook")
public class WahooWebhookController {

    private static final Logger log = LoggerFactory.getLogger(WahooWebhookController.class);
    static final String WORKOUT_SUMMARY = "workout_summary";

    private final WahooOAuthService oauthService;
    private final InboundWebhookStore webhookStore;
    private final WebhookRateLimiter rateLimiter;
    private final ObjectMapper objectMapper;

    public WahooWebhookController(WahooOAuthService oauthService,
                                  InboundWebhookStore webhookStore,
                                  WebhookRateLimiter rateLimiter,
                                  ObjectMapper objectMapper) {
        this.oauthService = oauthService;
        this.webhookStore = webhookStore;
        this.rateLimiter = rateLimiter;
        this.objectMapper = objectMapper;
    }

    @PostMapping
    public ResponseEntity<Void> receive(@RequestBody(required = false) byte[] body, HttpServletRequest request) {
        rateLimiter.check(WahooWebhookHandler.PROVIDER, request);
        JsonNode event = parse(body);
        if (event == null || !oauthService.isValidWebhookToken(event.path("webhook_token").asText(null))) {
            log.warn("Wahoo webhook rejected: missing or invalid webhook_token");
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        if (!WORKOUT_SUMMARY.equals(event.path("event_type").asText())) {
            return ResponseEntity.ok().build();
        }
        JsonNode userId = event.path("user").path("id");
        JsonNode summary = event.path(WORKOUT_SUMMARY);
        if (userId.isMissingNode() || userId.isNull() || !summary.isObject()) {
            return ResponseEntity.ok().build();
        }
        ObjectNode stored = objectMapper.createObjectNode();
        stored.put("userId", userId.asText());
        stored.set(WORKOUT_SUMMARY, summary);
        String payload = stored.toString();
        webhookStore.accept(new InboundWebhookStore.Event(WahooWebhookHandler.PROVIDER, WORKOUT_SUMMARY,
                WebhookPayloads.sha256(payload), payload));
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
