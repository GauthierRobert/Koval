package com.koval.trainingplannerbackend.integration.wahoo;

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
import java.util.Map;
import java.util.Optional;

/** Imports one stored Wahoo webhook ({@code {userId, workout_summary}}, as kept by {@link WahooWebhookController}). */
@Component
public class WahooWebhookHandler implements InboundWebhookHandler {

    public static final String PROVIDER = "wahoo";
    private static final Logger log = LoggerFactory.getLogger(WahooWebhookHandler.class);

    private final WahooActivitySyncService syncService;
    private final UserRepository userRepository;
    private final ObjectMapper objectMapper;

    public WahooWebhookHandler(WahooActivitySyncService syncService,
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
    @SuppressWarnings("unchecked")
    public void handle(InboundWebhookEvent event) {
        Map<String, Object> stored;
        try {
            stored = objectMapper.readValue(event.getPayload(), Map.class);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        Object wahooUserId = stored.get("userId");
        if (wahooUserId == null || !(stored.get(WahooWebhookController.WORKOUT_SUMMARY) instanceof Map<?, ?> summary)) {
            return;
        }
        Optional<User> user = userRepository.findByWahooUserId(String.valueOf(wahooUserId));
        if (user.isEmpty()) {
            log.debug("Wahoo webhook for unknown user");
            return;
        }
        syncService.importPushedSummary(user.get(), (Map<String, Object>) summary);
    }
}
