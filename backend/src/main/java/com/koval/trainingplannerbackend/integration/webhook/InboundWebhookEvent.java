package com.koval.trainingplannerbackend.integration.webhook;

import lombok.Getter;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

/**
 * One webhook notification received from a connected app (Strava, Garmin, COROS, Wahoo, Polar,
 * Suunto, Nolio), stored before it is acknowledged so that a failure while processing it (provider
 * down, token being refreshed, instance stopped) is retried instead of lost.
 *
 * <p>{@code dedupeKey} is unique: a provider re-delivering the same notification is stored once.
 * {@code expireAt} is set when the event reaches DONE or DEAD and the TTL index removes it then.
 */
@Getter
@Setter
@Document(collection = "inbound_webhook_events")
@CompoundIndex(name = "status_next_attempt_idx", def = "{'status': 1, 'nextAttemptAt': 1}")
public class InboundWebhookEvent {

    @Id
    private String id;

    /** Provider id, e.g. {@code strava}; selects the {@link InboundWebhookHandler}. */
    private String provider;
    /** Provider-specific event type, for logs and the handler (e.g. {@code activity:create}). */
    private String eventType;

    @Indexed(unique = true)
    private String dedupeKey;

    /** The notification as JSON text. */
    private String payload;
    /**
     * Koval user the event is restricted to, when the channel it came through only speaks for one
     * user (a Nolio personal app). Null when the event may concern any linked user.
     */
    private String scopeUserId;

    private InboundWebhookStatus status = InboundWebhookStatus.PENDING;
    private int attempts;
    /** When the event may be (re)processed: the retry time, or the lease end while PROCESSING. */
    private Instant nextAttemptAt;
    private String lastError;
    private Instant receivedAt;
    private Instant processedAt;

    /** Set once the event is DONE or DEAD; the TTL index deletes the document at that time. */
    @Indexed(expireAfter = "0s")
    private Instant expireAt;

    public InboundWebhookEvent() {}

    public InboundWebhookEvent(String provider, String eventType, String dedupeKey, String payload,
                               String scopeUserId, Instant receivedAt, Instant nextAttemptAt) {
        this.provider = provider;
        this.eventType = eventType;
        this.dedupeKey = dedupeKey;
        this.payload = payload;
        this.scopeUserId = scopeUserId;
        this.receivedAt = receivedAt;
        this.nextAttemptAt = nextAttemptAt;
    }
}
