package com.koval.trainingplannerbackend.integration.coros;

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
import java.util.Map;

/**
 * Receives COROS activity pushes ({@code {"sportDataList":[{openId, labelId, mode, ..., fitUrl}]}}).
 * The URL is registered with COROS when the partner app is set up. COROS authenticates each call
 * with the partner {@code client} id and {@code secret} headers; anything else gets 401.
 * Unauthenticated in SecurityConfig. COROS expects {@code {"result":"0000","message":"OK"}}.
 *
 * <p>Each record is stored as its own webhook event and imported asynchronously, with retries
 * ({@link CorosWebhookHandler}).
 */
@RestController
@RequestMapping("/api/integration/coros/webhook")
public class CorosWebhookController {

    private static final Logger log = LoggerFactory.getLogger(CorosWebhookController.class);
    static final Map<String, String> ACK = Map.of("result", CorosApiClient.SUCCESS, "message", "OK");

    private final CorosOAuthService oauthService;
    private final InboundWebhookStore webhookStore;
    private final WebhookRateLimiter rateLimiter;
    private final ObjectMapper objectMapper;

    public CorosWebhookController(CorosOAuthService oauthService,
                                  InboundWebhookStore webhookStore,
                                  WebhookRateLimiter rateLimiter,
                                  ObjectMapper objectMapper) {
        this.oauthService = oauthService;
        this.webhookStore = webhookStore;
        this.rateLimiter = rateLimiter;
        this.objectMapper = objectMapper;
    }

    @PostMapping
    public ResponseEntity<Map<String, String>> receive(
            @RequestHeader(value = "client", required = false) String client,
            @RequestHeader(value = "secret", required = false) String secret,
            @RequestBody(required = false) byte[] body,
            HttpServletRequest request) {
        rateLimiter.check(CorosWebhookHandler.PROVIDER, request);
        if (!oauthService.isValidWebhookCredentials(client, secret)) {
            log.warn("COROS webhook rejected: missing or invalid client credentials");
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        JsonNode records = parse(body);
        if (records == null) return ResponseEntity.ok(ACK);

        for (JsonNode record : records) {
            String openId = record.path("openId").asText(null);
            if (openId == null || openId.isBlank()) continue;
            String payload = record.toString();
            webhookStore.accept(new InboundWebhookStore.Event(CorosWebhookHandler.PROVIDER, "activity",
                    WebhookPayloads.sha256(payload), payload));
        }
        return ResponseEntity.ok(ACK);
    }

    private JsonNode parse(byte[] body) {
        if (body == null || body.length == 0) return null;
        try {
            JsonNode list = objectMapper.readTree(body).path("sportDataList");
            return list.isArray() ? list : null;
        } catch (IOException e) {
            return null;
        }
    }
}
