package com.koval.trainingplannerbackend.integration.garmin;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.AccountLinkingService;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.List;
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

    /** Feeds handled, in processing order. */
    public static final List<String> FEEDS = List.of("activities", "manuallyUpdatedActivities",
            "activityFiles", "deregistrations", "userPermissionsChange");

    /** Handles every entry of a whole push; a failing entry is logged and does not stop the others. */
    public void handle(JsonNode payload) {
        if (payload == null || !payload.isObject()) return;
        for (String feed : FEEDS) {
            JsonNode entries = payload.get(feed);
            if (entries == null || !entries.isArray()) continue;
            for (JsonNode entry : entries) {
                try {
                    handleEntry(feed, entry);
                } catch (RuntimeException e) {
                    log.warn("Failed to process Garmin {} notification: {}", feed, e.getMessage());
                }
            }
        }
    }

    /**
     * Handles one entry of feed {@code feed}. Entries for unknown users or unknown feeds are
     * ignored; a processing failure is thrown so the stored event can be retried.
     */
    public void handleEntry(String feed, JsonNode entry) {
        BiConsumer<User, Map<String, Object>> handler = handlerFor(feed);
        if (handler == null || entry == null) return;
        String garminUserId = entry.path("userId").asText(null);
        if (garminUserId == null || garminUserId.isBlank()) return;
        Optional<User> user = userRepository.findByGarminUserId(garminUserId);
        if (user.isEmpty()) {
            log.debug("Garmin {} notification for unknown user", feed);
            return;
        }
        handler.accept(user.get(), toMap(entry));
    }

    private BiConsumer<User, Map<String, Object>> handlerFor(String feed) {
        return switch (feed) {
            case "activities", "manuallyUpdatedActivities" -> syncService::importActivitySummary;
            case "activityFiles" -> syncService::importActivityFile;
            case "deregistrations" -> (user, entry) -> deregister(user);
            case "userPermissionsChange" -> this::applyPermissions;
            default -> null;
        };
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> toMap(JsonNode entry) {
        return objectMapper.convertValue(entry, Map.class);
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
}
