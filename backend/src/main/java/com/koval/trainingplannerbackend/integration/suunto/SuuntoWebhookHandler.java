package com.koval.trainingplannerbackend.integration.suunto;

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

/** Imports the workout named by a stored Suunto notification ({@code {"username","workoutid"}}). */
@Component
public class SuuntoWebhookHandler implements InboundWebhookHandler {

    public static final String PROVIDER = "suunto";
    private static final Logger log = LoggerFactory.getLogger(SuuntoWebhookHandler.class);

    private final SuuntoActivitySyncService syncService;
    private final UserRepository userRepository;
    private final ObjectMapper objectMapper;

    public SuuntoWebhookHandler(SuuntoActivitySyncService syncService,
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
        String username = payload.path("username").asText(null);
        String workoutId = payload.path("workoutid").asText(null);
        if (username == null || workoutId == null) return;
        Optional<User> user = userRepository.findBySuuntoUserId(username);
        if (user.isEmpty()) {
            log.debug("No user found for Suunto username {}", username);
            return;
        }
        syncService.importSingleWorkout(user.get(), workoutId);
    }
}
