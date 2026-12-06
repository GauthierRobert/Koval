package com.koval.trainingplannerbackend.integration.coros;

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

/** Imports one stored COROS push record ({@code {openId, labelId, mode, ..., fitUrl}}). */
@Component
public class CorosWebhookHandler implements InboundWebhookHandler {

    public static final String PROVIDER = "coros";
    private static final Logger log = LoggerFactory.getLogger(CorosWebhookHandler.class);

    private final CorosActivitySyncService syncService;
    private final UserRepository userRepository;
    private final ObjectMapper objectMapper;

    public CorosWebhookHandler(CorosActivitySyncService syncService,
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
        Map<String, Object> record;
        try {
            record = objectMapper.readValue(event.getPayload(), Map.class);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        Object openId = record.get("openId");
        if (openId == null) return;
        Optional<User> user = userRepository.findByCorosOpenId(String.valueOf(openId));
        if (user.isEmpty()) {
            log.debug("COROS push for unknown openId");
            return;
        }
        syncService.importPushedActivity(user.get(), record);
    }
}
