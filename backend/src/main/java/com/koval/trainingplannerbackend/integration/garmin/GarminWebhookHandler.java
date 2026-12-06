package com.koval.trainingplannerbackend.integration.garmin;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.integration.webhook.InboundWebhookEvent;
import com.koval.trainingplannerbackend.integration.webhook.InboundWebhookHandler;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.UncheckedIOException;

/**
 * Processes one stored Garmin push entry. Pushes are split per entry when received (the event
 * type is the feed name, the payload the entry), so one failing activity is retried alone.
 */
@Component
public class GarminWebhookHandler implements InboundWebhookHandler {

    public static final String PROVIDER = "garmin";

    private final GarminNotificationService notificationService;
    private final ObjectMapper objectMapper;

    public GarminWebhookHandler(GarminNotificationService notificationService, ObjectMapper objectMapper) {
        this.notificationService = notificationService;
        this.objectMapper = objectMapper;
    }

    @Override
    public String provider() {
        return PROVIDER;
    }

    @Override
    public void handle(InboundWebhookEvent event) {
        JsonNode entry;
        try {
            entry = objectMapper.readTree(event.getPayload());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        notificationService.handleEntry(event.getEventType(), entry);
    }
}
