package com.koval.trainingplannerbackend.integration.webhook;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;

/**
 * Entry point for webhook controllers: stores a verified notification, then hands it to
 * {@link InboundWebhookProcessor} asynchronously so the controller can answer 200 at once.
 * {@link InboundWebhookRetryJob} picks up whatever the async run did not finish.
 */
@Service
public class InboundWebhookStore {

    private static final Logger log = LoggerFactory.getLogger(InboundWebhookStore.class);

    private final InboundWebhookRepository repository;
    private final InboundWebhookProcessor processor;
    private final TaskScheduler taskScheduler;

    public InboundWebhookStore(InboundWebhookRepository repository,
                               InboundWebhookProcessor processor,
                               TaskScheduler taskScheduler) {
        this.repository = repository;
        this.processor = processor;
        this.taskScheduler = taskScheduler;
    }

    /** Stores and processes the event as soon as possible. See {@link #accept(Event, Duration)}. */
    public boolean accept(Event event) {
        return accept(event, Duration.ZERO);
    }

    /**
     * Stores the event and schedules its processing after {@code delay}. Returns false when an
     * event with the same dedupe key was already stored (a re-delivery): nothing is done then.
     */
    public boolean accept(Event event, Duration delay) {
        Instant now = Instant.now();
        Instant due = delay == null || delay.isNegative() ? now : now.plus(delay);
        InboundWebhookEvent stored;
        try {
            stored = repository.insert(new InboundWebhookEvent(event.provider(), event.eventType(),
                    event.provider() + ":" + event.dedupeKey(), event.payload(), event.scopeUserId(), now, due));
        } catch (DuplicateKeyException e) {
            log.debug("Webhook event {}:{} already received", event.provider(), event.dedupeKey());
            return false;
        }
        String id = stored.getId();
        if (due.isAfter(now)) {
            taskScheduler.schedule(() -> processor.process(id), due);
        } else {
            processor.processAsync(id);
        }
        return true;
    }

    /**
     * A verified notification to store.
     *
     * @param provider    provider id ({@code strava}, {@code garmin}, ...), selects the handler
     * @param eventType   provider-specific type, for logs and the handler
     * @param dedupeKey   identifies the notification within the provider (event id or content hash)
     * @param payload     the notification as JSON text
     * @param scopeUserId Koval user the event is restricted to, or null
     */
    public record Event(String provider, String eventType, String dedupeKey, String payload, String scopeUserId) {
        public Event(String provider, String eventType, String dedupeKey, String payload) {
            this(provider, eventType, dedupeKey, payload, null);
        }
    }
}
