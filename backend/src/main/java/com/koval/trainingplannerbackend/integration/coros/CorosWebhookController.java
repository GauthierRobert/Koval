package com.koval.trainingplannerbackend.integration.coros;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.User;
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
import java.util.Map;
import java.util.Optional;

/**
 * Receives COROS activity pushes ({@code {"sportDataList":[{openId, labelId, mode, ..., fitUrl}]}}).
 * The URL is registered with COROS when the partner app is set up. COROS authenticates each call
 * with the partner {@code client} id and {@code secret} headers; anything else gets 401.
 * Unauthenticated in SecurityConfig. COROS expects {@code {"result":"0000","message":"OK"}}.
 */
@RestController
@RequestMapping("/api/integration/coros/webhook")
public class CorosWebhookController {

    private static final Logger log = LoggerFactory.getLogger(CorosWebhookController.class);
    static final Map<String, String> ACK = Map.of("result", CorosApiClient.SUCCESS, "message", "OK");

    private final CorosOAuthService oauthService;
    private final CorosActivitySyncService syncService;
    private final UserRepository userRepository;
    private final ObjectMapper objectMapper;

    public CorosWebhookController(CorosOAuthService oauthService,
                                  CorosActivitySyncService syncService,
                                  UserRepository userRepository,
                                  ObjectMapper objectMapper) {
        this.oauthService = oauthService;
        this.syncService = syncService;
        this.userRepository = userRepository;
        this.objectMapper = objectMapper;
    }

    @PostMapping
    public ResponseEntity<Map<String, String>> receive(
            @RequestHeader(value = "client", required = false) String client,
            @RequestHeader(value = "secret", required = false) String secret,
            @RequestBody(required = false) byte[] body) {
        if (!oauthService.isValidWebhookCredentials(client, secret)) {
            log.warn("COROS webhook rejected: missing or invalid client credentials");
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        JsonNode records = parse(body);
        if (records == null) return ResponseEntity.ok(ACK);

        Thread.startVirtualThread(() -> process(records));
        return ResponseEntity.ok(ACK);
    }

    @SuppressWarnings("unchecked")
    void process(JsonNode records) {
        for (JsonNode node : records) {
            String openId = node.path("openId").asText(null);
            if (openId == null || openId.isBlank()) continue;
            try {
                Optional<User> user = userRepository.findByCorosOpenId(openId);
                if (user.isEmpty()) {
                    log.debug("COROS push for unknown openId");
                    continue;
                }
                syncService.importPushedActivity(user.get(), objectMapper.convertValue(node, Map.class));
            } catch (RuntimeException e) {
                log.warn("Failed to process COROS push: {}", e.getMessage());
            }
        }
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
