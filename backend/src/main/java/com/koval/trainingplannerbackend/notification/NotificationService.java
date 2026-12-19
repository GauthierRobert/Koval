package com.koval.trainingplannerbackend.notification;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.mongodb.core.MongoTemplate;
import com.mongodb.client.result.UpdateResult;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.schema.JsonSchemaObject;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.http.MediaType;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.atomic.AtomicInteger;

@Service
public class NotificationService {

    private static final Logger log = LoggerFactory.getLogger(NotificationService.class);

    private final UserRepository userRepository;
    private final FirebaseConfig fcmConfig;
    private final RestClient fcmRestClient;
    private final NotificationRepository notificationRepository;
    private final MongoTemplate mongoTemplate;

    public NotificationService(UserRepository userRepository,
                               FirebaseConfig fcmConfig,
                               RestClient fcmRestClient,
                               NotificationRepository notificationRepository,
                               MongoTemplate mongoTemplate) {
        this.userRepository = userRepository;
        this.fcmConfig = fcmConfig;
        this.fcmRestClient = fcmRestClient;
        this.notificationRepository = notificationRepository;
        this.mongoTemplate = mongoTemplate;
    }

    @Async
    public void sendToUser(String userId, String title, String body, Map<String, String> data) {
        sendToUsers(List.of(userId), title, body, data);
    }

    @Async
    public void sendToUsers(List<String> userIds, String title, String body, Map<String, String> data) {
        sendToUsers(userIds, title, body, data, null);
    }

    /**
     * Send a notification to users, optionally filtering by preference type.
     *
     * @param preferenceType if non-null, only sends to users whose NotificationPreferences
     *                       has the corresponding flag enabled. Valid values match
     *                       NotificationPreferences field names.
     */
    @Async
    public void sendToUsers(List<String> userIds, String title, String body,
                            Map<String, String> data, String preferenceType) {
        List<String> allTokens = new ArrayList<>();
        Map<String, List<String>> tokensByUser = new HashMap<>();

        // Only the push targets are read (tokens + preferences), not whole user documents.
        List<User> users = userRepository.findNotificationTargetsByIdIn(userIds);
        String type = Optional.ofNullable(data).map(d -> d.getOrDefault("type", preferenceType)).orElse(preferenceType);

        List<Notification> inApp = new ArrayList<>(users.size());
        for (User user : users) {
            if (preferenceType != null && !isPreferenceEnabled(user, preferenceType)) {
                log.debug("User {} has {} preference disabled — skipping", user.getId(), preferenceType);
                continue;
            }

            // Persist in-app notification regardless of FCM availability so users
            // see history even when push delivery fails.
            inApp.add(new Notification(user.getId(), type, title, body, data));

            List<String> tokens = user.getFcmTokens();
            if (tokens != null && !tokens.isEmpty()) {
                allTokens.addAll(tokens);
                tokensByUser.put(user.getId(), new ArrayList<>(tokens));
            }
        }
        persistNotifications(inApp);

        if (!fcmConfig.isAvailable()) {
            log.debug("FCM not initialized — persisted only: {}", title);
            return;
        }
        if (allTokens.isEmpty()) {
            log.debug("No FCM tokens found for users {} — persisted only", userIds);
            return;
        }

        sendToTokens(allTokens, title, body, data, tokensByUser);
    }

    /** One bulk insert for the whole recipient list instead of a round trip per user. */
    private void persistNotifications(List<Notification> notifications) {
        if (notifications.isEmpty()) return;
        try {
            notificationRepository.insert(notifications);
        } catch (Exception e) {
            // Persistence must never block FCM dispatch.
            log.warn("Failed to persist {} notifications: {}", notifications.size(), e.getMessage());
        }
    }

    private boolean isPreferenceEnabled(User user, String preferenceType) {
        NotificationPreferences prefs = Optional.ofNullable(user.getNotificationPreferences())
                .orElseGet(NotificationPreferences::new);
        return switch (preferenceType) {
            case "workoutAssigned" -> prefs.workoutAssigned();
            case "workoutReminder" -> prefs.workoutReminder();
            case "workoutCompletedCoach" -> prefs.workoutCompletedCoach();
            case "clubSessionCreated" -> prefs.clubSessionCreated();
            case "clubSessionCancelled" -> prefs.clubSessionCancelled();
            case "waitingListPromoted" -> prefs.waitingListPromoted();
            case "planActivated" -> prefs.planActivated();
            case "clubAnnouncement" -> prefs.clubAnnouncement();
            case "sessionImported" -> prefs.sessionImported();
            default -> true;
        };
    }

    private void sendToTokens(List<String> tokens, String title, String body,
                              Map<String, String> data, Map<String, List<String>> tokensByUser) {
        String accessToken;
        try {
            accessToken = fcmConfig.getAccessToken();
        } catch (IOException e) {
            log.error("Failed to get FCM access token: {}", e.getMessage());
            return;
        }

        String sendUrl = "/v1/projects/" + fcmConfig.getProjectId() + "/messages:send";
        AtomicInteger successCount = new AtomicInteger();
        AtomicInteger failureCount = new AtomicInteger();
        ConcurrentLinkedQueue<String> staleTokens = new ConcurrentLinkedQueue<>();

        // Fan out token sends in parallel — one slow/timeout token shouldn't block the rest.
        // One virtual thread per POST: the sends are blocking HTTP, so they must not occupy the
        // CPU-sized common ForkJoinPool (2 threads on a small Cloud Run instance).
        try (ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor()) {
            List<CompletableFuture<Void>> futures = tokens.stream()
                    .map(token -> CompletableFuture.runAsync(() -> sendOne(
                            token, sendUrl, accessToken, title, body, data,
                            successCount, failureCount, staleTokens), executor))
                    .toList();
            CompletableFuture.allOf(futures.toArray(CompletableFuture[]::new)).join();
        }

        if (!staleTokens.isEmpty()) {
            removeStaleTokens(new ArrayList<>(staleTokens), tokensByUser);
        }

        log.info("FCM notification sent: {} success, {} failure", successCount.get(), failureCount.get());
    }

    private void sendOne(String token, String sendUrl, String accessToken,
                         String title, String body, Map<String, String> data,
                         AtomicInteger successCount, AtomicInteger failureCount,
                         ConcurrentLinkedQueue<String> staleTokens) {
        Map<String, Object> message = buildMessage(token, title, body, data);
        try {
            fcmRestClient.post()
                    .uri(sendUrl)
                    .header("Authorization", "Bearer " + accessToken)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("message", message))
                    .retrieve()
                    .toBodilessEntity();
            successCount.incrementAndGet();
        } catch (org.springframework.web.client.RestClientException e) {
            failureCount.incrementAndGet();
            String errorMsg = e.getMessage();
            log.warn("FCM send failed for token: {}", errorMsg);
            if (errorMsg != null && (errorMsg.contains("UNREGISTERED") || errorMsg.contains("INVALID_ARGUMENT"))) {
                staleTokens.add(token);
            }
        }
    }

    private Map<String, Object> buildMessage(String token, String title, String body, Map<String, String> data) {
        // Data-only message: the service worker's onBackgroundMessage is the single display
        // path. A "notification" key would additionally be auto-displayed by both the FCM SDK
        // and the Angular service worker, showing the same notification up to three times.
        Map<String, String> payload = new HashMap<>();
        if (data != null) {
            payload.putAll(data);
        }
        payload.put("title", title);
        payload.put("body", body);

        Map<String, Object> message = new HashMap<>();
        message.put("token", token);
        message.put("data", payload);
        return message;
    }

    private void removeStaleTokens(List<String> staleTokens, Map<String, List<String>> tokensByUser) {
        List<String> affectedUserIds = tokensByUser.entrySet().stream()
                .filter(e -> e.getValue().stream().anyMatch(staleTokens::contains))
                .map(Map.Entry::getKey)
                .toList();
        if (affectedUserIds.isEmpty()) return;

        // Targeted $pullAll per user instead of re-reading and re-saving whole user documents.
        for (String userId : affectedUserIds) {
            List<String> toRemove = tokensByUser.get(userId).stream().filter(staleTokens::contains).toList();
            UpdateResult result = mongoTemplate.updateFirst(
                    Query.query(Criteria.where("_id").is(userId).and("fcmTokens").in(toRemove)),
                    new Update().pullAll("fcmTokens", toRemove.toArray()),
                    User.class);
            if (result.getMatchedCount() > 0) {
                log.info("Removed {} stale FCM tokens from user {}", toRemove.size(), userId);
            }
        }
    }

    public void registerToken(String userId, String token) {
        if (token == null || token.isBlank()) {
            throw new ValidationException("FCM token is required");
        }
        // A device token identifies one physical device: when another account signs in on it,
        // detach the token from the previous account so its pushes stop reaching this device.
        // Targeted updates: no read-modify-save of whole user documents.
        mongoTemplate.updateMulti(
                Query.query(Criteria.where("fcmTokens").is(token).and("_id").ne(userId)),
                new Update().pull("fcmTokens", token),
                User.class);
        // $addToSet adds the token only when absent; it needs an array (or a missing field).
        UpdateResult added = mongoTemplate.updateFirst(
                Query.query(Criteria.where("_id").is(userId).and("fcmTokens").not().type(JsonSchemaObject.Type.NULL)),
                new Update().addToSet("fcmTokens", token),
                User.class);
        if (added.getMatchedCount() > 0) return;
        // Explicit null token list: start a new one.
        UpdateResult created = mongoTemplate.updateFirst(
                Query.query(Criteria.where("_id").is(userId).and("fcmTokens").type(JsonSchemaObject.Type.NULL)),
                Update.update("fcmTokens", new ArrayList<>(List.of(token))),
                User.class);
        if (created.getMatchedCount() == 0) {
            throw new IllegalArgumentException("User not found: " + userId);
        }
    }

    public void unregisterToken(String userId, String token) {
        userRepository.findById(userId).ifPresent(user -> {
            if (user.getFcmTokens() != null && user.getFcmTokens().remove(token)) {
                userRepository.save(user);
            }
        });
    }

    public NotificationPreferences getPreferences(String userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + userId));
        return Optional.ofNullable(user.getNotificationPreferences()).orElseGet(NotificationPreferences::new);
    }

    public NotificationPreferences updatePreferences(String userId, NotificationPreferences prefs) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + userId));
        user.setNotificationPreferences(prefs);
        userRepository.save(user);
        return prefs;
    }

    // -------- Notification center (in-app history) --------

    public org.springframework.data.domain.Page<Notification> listNotifications(String userId,
                                                                                 org.springframework.data.domain.Pageable pageable) {
        return notificationRepository.findByUserIdOrderByCreatedAtDesc(userId, pageable);
    }

    public long countUnread(String userId) {
        return notificationRepository.countByUserIdAndReadFalse(userId);
    }

    public void markRead(String userId, String notificationId) {
        notificationRepository.findById(notificationId).ifPresent(n -> {
            if (!n.getUserId().equals(userId)) {
                throw new ForbiddenOperationException("Notification does not belong to user");
            }
            if (!n.isRead()) {
                n.setRead(Boolean.TRUE);
                n.setReadAt(Instant.now());
                notificationRepository.save(n);
            }
        });
    }

    /** One bulk update, however many notifications are unread. */
    public int markAllRead(String userId) {
        return Math.toIntExact(notificationRepository.markAllReadByUserId(userId, Instant.now()));
    }

    /**
     * Store the user's IANA time zone (sent by the browser) so daily reminders go out at their local
     * morning. Unknown ids are rejected; an unchanged zone is not re-saved.
     */
    public void updateTimeZone(String userId, String timeZone) {
        String zone = UserTimeZones.normalize(timeZone)
                .orElseThrow(() -> new ValidationException("Unknown time zone: " + timeZone, "INVALID_TIME_ZONE"));
        // Targeted write (no read-modify-save of the whole user): runs on every app load.
        mongoTemplate.updateFirst(
                Query.query(Criteria.where("_id").is(userId).and("timeZone").ne(zone)),
                Update.update("timeZone", zone),
                User.class);
    }

    public void deleteNotification(String userId, String notificationId) {
        notificationRepository.findById(notificationId).ifPresent(n -> {
            if (!n.getUserId().equals(userId)) {
                throw new ForbiddenOperationException("Notification does not belong to user");
            }
            notificationRepository.deleteById(notificationId);
        });
    }
}
