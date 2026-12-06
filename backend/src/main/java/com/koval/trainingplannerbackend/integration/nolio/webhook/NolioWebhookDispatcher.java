package com.koval.trainingplannerbackend.integration.nolio.webhook;

import com.koval.trainingplannerbackend.integration.nolio.NolioConnectionService;
import com.koval.trainingplannerbackend.integration.nolio.NolioObjects;
import com.koval.trainingplannerbackend.integration.webhook.InboundWebhookEvent;
import com.koval.trainingplannerbackend.integration.webhook.InboundWebhookHandler;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.LinkedHashSet;
import java.util.Set;

/**
 * Routes verified Nolio API v2 webhook events, once stored by {@link NolioWebhookController}.
 * Nolio retries a delivery up to 5 times with the same event {@code id}: the store keeps one
 * event per id (and per personal app), so retries are dropped there. Unknown types (new ones will
 * be added) are ignored. Subscribe the app to: {@code real.training.created|updated|deleted},
 * {@code planned.training.created|updated|deleted} ({@code access.ended} is always sent).
 */
@Component
public class NolioWebhookDispatcher implements InboundWebhookHandler {

    public static final String PROVIDER = "nolio";
    static final String PLANNED_CREATED = "planned.training.created";
    private static final Logger log = LoggerFactory.getLogger(NolioWebhookDispatcher.class);

    private final NolioSessionSyncService sessionSyncService;
    private final NolioPlannedSyncService plannedSyncService;
    private final NolioConnectionService connectionService;

    public NolioWebhookDispatcher(NolioSessionSyncService sessionSyncService,
                                  NolioPlannedSyncService plannedSyncService,
                                  NolioConnectionService connectionService) {
        this.sessionSyncService = sessionSyncService;
        this.plannedSyncService = plannedSyncService;
        this.connectionService = connectionService;
    }

    @Override
    public String provider() {
        return PROVIDER;
    }

    @Override
    public void handle(InboundWebhookEvent stored) {
        NolioWebhookEvent event = NolioWebhookEvent.parse(
                stored.getPayload() == null ? null : stored.getPayload().getBytes(StandardCharsets.UTF_8));
        if (event == null) return;
        dispatch(stored.getScopeUserId() == null ? event : event.ownedBy(stored.getScopeUserId()));
    }

    void dispatch(NolioWebhookEvent event) {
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
