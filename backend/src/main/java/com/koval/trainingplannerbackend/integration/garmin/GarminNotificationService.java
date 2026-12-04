package com.koval.trainingplannerbackend.integration.garmin;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.AccountLinkingService;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.Optional;
import java.util.function.BiConsumer;

/**
 * Routes Garmin push notifications to the Koval user they concern. Each feed is a top-level
 * array whose entries carry the Garmin {@code userId}:
 * <ul>
 *   <li>{@code activities} / {@code manuallyUpdatedActivities} — activity summaries.</li>
 *   <li>{@code activityFiles} — FIT file {@code callbackURL}s.</li>
 *   <li>{@code deregistrations} — the user revoked Koval in Garmin Connect.</li>
 *   <li>{@code userPermissionsChange} — the user changed the data they share.</li>
 * </ul>
 * Entries for unknown users are ignored; one failing entry never stops the others.
 */
@Service
public class GarminNotificationService {

    private static final Logger log = LoggerFactory.getLogger(GarminNotificationService.class);
    static final String WORKOUT_IMPORT = "WORKOUT_IMPORT";

    private final GarminActivitySyncService syncService;
    private final UserRepository userRepository;
    private final ObjectMapper objectMapper;

    public GarminNotificationService(GarminActivitySyncService syncService,
                                     UserRepository userRepository,
                                     ObjectMapper objectMapper) {
        this.syncService = syncService;
        this.userRepository = userRepository;
        this.objectMapper = objectMapper;
    }

    public void handle(JsonNode payload) {
        if (payload == null || !payload.isObject()) return;
        forEachEntry(payload, "activities", syncService::importActivitySummary);
        forEachEntry(payload, "manuallyUpdatedActivities", syncService::importActivitySummary);
        forEachEntry(payload, "activityFiles", syncService::importActivityFile);
        forEachEntry(payload, "deregistrations", (user, entry) -> deregister(user));
        forEachEntry(payload, "userPermissionsChange", this::applyPermissions);
    }

    private void deregister(User user) {
        userRepository.save(AccountLinkingService.clearGarmin(user));
        log.info("Garmin deregistered user {}", user.getId());
    }

    /** Turns workout auto-push off when the athlete stops sharing the Training API permission. */
    private void applyPermissions(User user, Map<String, Object> entry) {
        Object permissions = entry.get("permissions");
        boolean canImportWorkouts = permissions instanceof Iterable<?> list
                && containsValue(list, WORKOUT_IMPORT);
        if (!canImportWorkouts && Boolean.TRUE.equals(user.getGarminAutoPushWorkouts())) {
            user.setGarminAutoPushWorkouts(false);
            userRepository.save(user);
            log.info("Garmin workout import permission revoked for user {}; auto-push disabled", user.getId());
        }
    }

    private static boolean containsValue(Iterable<?> list, String value) {
        for (Object item : list) {
            if (value.equals(String.valueOf(item))) return true;
        }
        return false;
    }

    @SuppressWarnings("unchecked")
    private void forEachEntry(JsonNode payload, String feed, BiConsumer<User, Map<String, Object>> handler) {
        JsonNode entries = payload.get(feed);
        if (entries == null || !entries.isArray()) return;
        for (JsonNode node : entries) {
            String garminUserId = node.path("userId").asText(null);
            if (garminUserId == null || garminUserId.isBlank()) continue;
            try {
                Optional<User> user = userRepository.findByGarminUserId(garminUserId);
                if (user.isEmpty()) {
                    log.debug("Garmin {} notification for unknown user", feed);
                    continue;
                }
                handler.accept(user.get(), objectMapper.convertValue(node, Map.class));
            } catch (RuntimeException e) {
                log.warn("Failed to process Garmin {} notification: {}", feed, e.getMessage());
            }
        }
    }
}
