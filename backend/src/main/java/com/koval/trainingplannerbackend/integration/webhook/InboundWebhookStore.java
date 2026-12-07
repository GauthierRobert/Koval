package com.koval.trainingplannerbackend.integration.webhook;

import com.mongodb.MongoBulkWriteException;
import com.mongodb.bulk.BulkWriteError;
import org.bson.types.ObjectId;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.util.MongoDbErrorCodes;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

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
    private final MongoTemplate mongoTemplate;

    public InboundWebhookStore(InboundWebhookRepository repository,
                               InboundWebhookProcessor processor,
                               TaskScheduler taskScheduler,
                               MongoTemplate mongoTemplate) {
        this.repository = repository;
        this.processor = processor;
        this.taskScheduler = taskScheduler;
        this.mongoTemplate = mongoTemplate;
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
            stored = repository.insert(toDocument(event, now, due));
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
     * Same outcome as calling {@link #accept(Event)} for each event in order, with one ordered
     * {@code insertMany} instead of one insert per event: an event whose dedupe key is already
     * stored (or repeated earlier in the list) is skipped and the following ones are still stored;
     * every stored event is processed as soon as possible. When an insert fails for another
     * reason, the events before it stay stored and processed, and the rest go through
     * {@link #accept(Event)} one by one, which rethrows the failure exactly as the per-event loop did.
     */
    public void acceptAll(List<Event> events) {
        List<Event> remaining = events;
        while (!remaining.isEmpty()) {
            Instant now = Instant.now();
            List<InboundWebhookEvent> documents = new ArrayList<>(remaining.size());
            for (Event event : remaining) {
                InboundWebhookEvent document = toDocument(event, now, now);
                // Ids are set up front so the ones stored before a failing entry are known.
                document.setId(new ObjectId().toHexString());
                documents.add(document);
            }
            try {
                mongoTemplate.insert(documents, InboundWebhookEvent.class);
            } catch (DataAccessException e) {
                BulkWriteError error = firstWriteError(e);
                if (error == null) {
                    // Unknown which entries were stored: those that were come back as duplicates.
                    remaining.forEach(this::accept);
                    return;
                }
                int failedAt = error.getIndex();
                documents.subList(0, failedAt).forEach(d -> processor.processAsync(d.getId()));
                if (!MongoDbErrorCodes.isDuplicateKeyCode(error.getCode())) {
                    remaining.subList(failedAt, remaining.size()).forEach(this::accept);
                    return;
                }
                Event duplicate = remaining.get(failedAt);
                log.debug("Webhook event {}:{} already received", duplicate.provider(), duplicate.dedupeKey());
                remaining = remaining.subList(failedAt + 1, remaining.size());
                continue;
            }
            documents.forEach(d -> processor.processAsync(d.getId()));
            return;
        }
    }

    private static BulkWriteError firstWriteError(Throwable e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof MongoBulkWriteException bulk && !bulk.getWriteErrors().isEmpty()) {
                return bulk.getWriteErrors().getFirst();
            }
        }
        return null;
    }

    private static InboundWebhookEvent toDocument(Event event, Instant now, Instant due) {
        return new InboundWebhookEvent(event.provider(), event.eventType(),
                event.provider() + ":" + event.dedupeKey(), event.payload(), event.scopeUserId(), now, due);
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
