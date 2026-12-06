package com.koval.trainingplannerbackend.integration.polar;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.integration.webhook.InboundWebhookEvent;
import com.koval.trainingplannerbackend.integration.webhook.InboundWebhookHandler;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.Optional;

/**
 * Processes a stored Polar {@code EXERCISE} notification: pulls the user's new exercises through
 * an AccessLink transaction (several sequential calls, hence off the request thread).
 */
@Component
public class PolarWebhookHandler implements InboundWebhookHandler {

    public static final String PROVIDER = "polar";
    private static final Logger log = LoggerFactory.getLogger(PolarWebhookHandler.class);

    private final PolarActivitySyncService syncService;
    private final UserRepository userRepository;
    private final ObjectMapper objectMapper;

    public PolarWebhookHandler(PolarActivitySyncService syncService,
                               UserRepository userRepository,
                               ObjectMapper objectMapper) {
        this.syncService = syncService;
        this.userRepository = userRepository;
        this.objectMapper = objectMapper;
    }

    @Override
    public String provider() {
        return PROVIDER;
    }

    @Override
    public void handle(InboundWebhookEvent event) {
        JsonNode payload;
        try {
            payload = objectMapper.readTree(event.getPayload());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        JsonNode polarUserId = payload.get("user_id");
        if (polarUserId == null || polarUserId.isNull()) return;
        Optional<User> user = userRepository.findByPolarUserId(polarUserId.asText());
        if (user.isEmpty()) {
            log.warn("Polar webhook for unknown polarUserId={}", polarUserId.asText());
            return;
        }
        syncService.importNewExercises(user.get().getId());
    }
}
