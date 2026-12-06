package com.koval.trainingplannerbackend.integration.strava;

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
 * Processes stored Strava webhook events:
 * <ul>
 *   <li>{@code activity:create} — imports the activity;</li>
 *   <li>{@code activity:update} — refreshes the imported session (or imports it if missed);</li>
 *   <li>{@code activity:delete} — deletes or unlinks the imported session;</li>
 *   <li>{@code athlete:update} with {@code updates.authorized = "false"} — the athlete revoked Koval.</li>
 * </ul>
 */
@Component
public class StravaWebhookHandler implements InboundWebhookHandler {

    public static final String PROVIDER = "strava";
    private static final Logger log = LoggerFactory.getLogger(StravaWebhookHandler.class);

    private final StravaActivitySyncService syncService;
    private final StravaActivityLifecycleService lifecycleService;
    private final UserRepository userRepository;
    private final ObjectMapper objectMapper;

    public StravaWebhookHandler(StravaActivitySyncService syncService,
                                StravaActivityLifecycleService lifecycleService,
                                UserRepository userRepository,
                                ObjectMapper objectMapper) {
        this.syncService = syncService;
        this.lifecycleService = lifecycleService;
        this.userRepository = userRepository;
        this.objectMapper = objectMapper;
    }

    @Override
    public String provider() {
        return PROVIDER;
    }

    @Override
    public void handle(InboundWebhookEvent stored) {
        JsonNode event = parse(stored.getPayload());
        String objectType = event.path("object_type").asText("");
        String aspectType = event.path("aspect_type").asText("");
        String ownerId = idText(event.path("owner_id"));
        String objectId = idText(event.path("object_id"));
        if (ownerId == null || objectId == null) return;

        if ("athlete".equals(objectType)) {
            if (isDeauthorization(event)) lifecycleService.deauthorize(ownerId);
            return;
        }
        if (!"activity".equals(objectType)) return;

        Optional<User> user = userRepository.findByStravaId(ownerId);
        if (user.isEmpty()) {
            log.debug("No user found for Strava athlete {}", ownerId);
            return;
        }
        switch (aspectType) {
            case "create" -> syncService.importSingleActivity(user.get(), objectId);
            case "update" -> lifecycleService.applyUpdate(user.get(), objectId);
            case "delete" -> lifecycleService.applyDelete(user.get(), objectId);
            default -> log.debug("Ignoring Strava activity event {}", aspectType);
        }
    }

    /** {@code athlete:update} with {@code "updates": {"authorized": "false"}}. */
    static boolean isDeauthorization(JsonNode event) {
        return "athlete".equals(event.path("object_type").asText())
                && "false".equalsIgnoreCase(event.path("updates").path("authorized").asText());
    }

    /** Whether a received event is one this handler acts on (others are acknowledged and dropped). */
    static boolean isSupported(JsonNode event) {
        String objectType = event.path("object_type").asText("");
        String aspectType = event.path("aspect_type").asText("");
        if ("athlete".equals(objectType)) return isDeauthorization(event);
        return "activity".equals(objectType)
                && ("create".equals(aspectType) || "update".equals(aspectType) || "delete".equals(aspectType));
    }

    static String idText(JsonNode node) {
        if (node == null || node.isMissingNode() || node.isNull()) return null;
        if (node.isNumber()) return String.valueOf(node.longValue());
        String text = node.asText();
        return text.matches("\\d{1,20}") ? text : null;
    }

    private JsonNode parse(String payload) {
        try {
            return objectMapper.readTree(payload);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
