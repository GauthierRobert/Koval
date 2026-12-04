package com.koval.trainingplannerbackend.integration.nolio.webhook;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.koval.trainingplannerbackend.integration.nolio.NolioConnectionService;
import com.koval.trainingplannerbackend.integration.nolio.NolioObjects;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.LinkedHashSet;
import java.util.Set;

/**
 * Routes verified Nolio API v2 webhook events. Nolio retries a delivery up to 5 times with
 * the same event {@code id}, so ids are deduplicated; unknown types (new ones will be added)
 * are ignored. Subscribe the app to: {@code real.training.created|updated|deleted},
 * {@code planned.training.created|updated|deleted} ({@code access.ended} is always sent).
 */
@Service
public class NolioWebhookDispatcher {

    private static final Logger log = LoggerFactory.getLogger(NolioWebhookDispatcher.class);

    private final NolioSessionSyncService sessionSyncService;
    private final NolioPlannedSyncService plannedSyncService;
    private final NolioConnectionService connectionService;
    private final Cache<String, Boolean> seenEvents = Caffeine.newBuilder()
            .maximumSize(50_000).expireAfterWrite(Duration.ofDays(1)).build();

    public NolioWebhookDispatcher(NolioSessionSyncService sessionSyncService,
                                  NolioPlannedSyncService plannedSyncService,
                                  NolioConnectionService connectionService) {
        this.sessionSyncService = sessionSyncService;
        this.plannedSyncService = plannedSyncService;
        this.connectionService = connectionService;
    }

    @Async
    public void dispatchAsync(NolioWebhookEvent event) {
        try {
            dispatch(event);
        } catch (RuntimeException e) {
            log.warn("Nolio webhook {} ({}) failed: {}", event.id(), event.type(), e.getMessage());
        }
    }

    void dispatch(NolioWebhookEvent event) {
        String dedupKey = event.dedupKey();
        if (dedupKey != null && seenEvents.asMap().putIfAbsent(dedupKey, Boolean.TRUE) != null) {
            log.debug("Nolio webhook {} already handled (retry)", event.id());
            return;
        }
        String type = event.type();
        if ("ping".equals(type)) {
            log.info("Nolio webhook test delivery (ping) received");
        } else if (type.startsWith("real.training.")) {
            sessionSyncService.handle(event);
        } else if (type.startsWith("planned.training.")) {
            plannedSyncService.handle(event);
        } else if ("access.ended".equals(type)) {
            accessEndedUsers(event).forEach(nolioUserId -> connectionService.onAccessEnded(nolioUserId, event.ownerUserId()));
        } else {
            log.debug("Ignoring Nolio webhook type {}", type);
        }
    }

    /** The user whose access ended: the object itself, or the user it names. */
    private static Set<String> accessEndedUsers(NolioWebhookEvent event) {
        Set<String> ids = new LinkedHashSet<>();
        String objectId = event.objectId();
        if (objectId != null && objectId.startsWith("usr_")) ids.add(objectId);
        ids.addAll(NolioObjects.userIds(event.object()));
        if (ids.isEmpty()) {
            log.warn("Nolio access.ended event {} names no user: {}", event.id(), event.object());
        }
        return ids;
    }
}
