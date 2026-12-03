package com.koval.trainingplannerbackend.integration.suunto;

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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Pattern;

/**
 * Receives Suunto workout notifications. The callback URL is configured statically in the
 * Suunto API zone app profile (no subscribe API); Suunto POSTs {@code username} (the Suunto
 * account id we store as {@code suuntoUserId}) and {@code workoutid} for each newly synced
 * workout. Unauthenticated in SecurityConfig.
 *
 * <p>When {@code suunto.webhook-secret} is set, every notification must carry a valid
 * {@code X-HMAC-SHA256-Signature} (HMAC-SHA256 of the raw body) or it is rejected with 401.
 * Until the secret is provisioned, notifications are still processed (a warning is logged once)
 * so production imports keep working; the ids are strictly validated either way.
 */
@RestController
@RequestMapping("/api/integration/suunto/webhook")
public class SuuntoWebhookController {

    private static final Logger log = LoggerFactory.getLogger(SuuntoWebhookController.class);
    private static final Pattern USERNAME = Pattern.compile("^[A-Za-z0-9_.@-]{1,128}$");

    private final SuuntoActivitySyncService syncService;
    private final UserRepository userRepository;
    private final SuuntoWebhookSignatureVerifier signatureVerifier;
    private final ObjectMapper objectMapper;
    private final AtomicBoolean unsignedWarningLogged = new AtomicBoolean(false);

    public SuuntoWebhookController(SuuntoActivitySyncService syncService,
                                   UserRepository userRepository,
                                   SuuntoWebhookSignatureVerifier signatureVerifier,
                                   ObjectMapper objectMapper) {
        this.syncService = syncService;
        this.userRepository = userRepository;
        this.signatureVerifier = signatureVerifier;
        this.objectMapper = objectMapper;
    }

    /**
     * Acks immediately and imports asynchronously. Accepts the parameters either as query
     * params or as a JSON body — Suunto's docs only guarantee the names, not the transport.
     */
    @PostMapping
    public ResponseEntity<Void> receive(
            @RequestParam(value = "username", required = false) String usernameParam,
            @RequestParam(value = "workoutid", required = false) String workoutIdParam,
            @RequestHeader(value = SuuntoWebhookSignatureVerifier.SIGNATURE_HEADER, required = false) String signature,
            @RequestBody(required = false) byte[] rawBody) {

        byte[] body = rawBody != null ? rawBody : new byte[0];
        if (signatureVerifier.isConfigured()) {
            if (!signatureVerifier.isValid(body, signature)) {
                log.warn("Suunto webhook rejected: missing or invalid signature");
                return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
            }
        } else if (unsignedWarningLogged.compareAndSet(false, true)) {
            log.warn("SUUNTO_WEBHOOK_SECRET is not configured — Suunto webhook notifications are "
                    + "processed without signature verification");
        }

        JsonNode json = parse(body);
        String username = firstNonBlank(usernameParam, json, "username");
        String workoutId = firstNonBlank(workoutIdParam, json, "workoutid");

        if (username == null || workoutId == null) {
            log.warn("Suunto webhook missing username or workoutid");
            return ResponseEntity.ok().build();
        }
        if (!USERNAME.matcher(username).matches() || !SuuntoApiClient.isValidResourceId(workoutId)) {
            log.warn("Suunto webhook rejected: malformed username or workoutid");
            return ResponseEntity.badRequest().build();
        }

        Thread.startVirtualThread(() -> {
            try {
                Optional<User> userOpt = userRepository.findBySuuntoUserId(username);
                if (userOpt.isEmpty()) {
                    log.debug("No user found for Suunto username {}", username);
                    return;
                }
                syncService.importSingleWorkout(userOpt.get(), workoutId);
            } catch (RuntimeException e) {
                log.warn("Failed to process Suunto webhook for workout {}: {}", workoutId, e.getMessage());
            }
        });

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

    private static String firstNonBlank(String param, JsonNode body, String key) {
        if (param != null && !param.isBlank()) return param;
        if (body != null && body.hasNonNull(key)) {
            String value = body.get(key).asText();
            if (!value.isBlank()) return value;
        }
        return null;
    }
}
