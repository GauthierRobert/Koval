package com.koval.trainingplannerbackend.integration.webhook;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Runs stored webhook events through their provider's {@link InboundWebhookHandler}.
 *
 * <p>An event is first claimed with an atomic update (PENDING/FAILED, or a PROCESSING lease that
 * expired, whose {@code nextAttemptAt} is due → PROCESSING until now + lease), so two instances
 * never handle it at the same time and an instance stopped mid-way only delays it by the lease.
 * A failure schedules the next attempt with exponential back-off; after {@code max-attempts} the
 * event is DEAD. DONE and DEAD events get an {@code expireAt} so the TTL index cleans them up.
 */
@Component
public class InboundWebhookProcessor {

    private static final Logger log = LoggerFactory.getLogger(InboundWebhookProcessor.class);
    static final Set<InboundWebhookStatus> CLAIMABLE = EnumSet.of(
            InboundWebhookStatus.PENDING, InboundWebhookStatus.FAILED, InboundWebhookStatus.PROCESSING);
    private static final int MAX_ERROR_LENGTH = 500;

    private final MongoTemplate mongoTemplate;
    private final Map<String, InboundWebhookHandler> handlers;
    private final int maxAttempts;
    private final Duration retryBase;
    private final Duration retryMax;
    private final Duration lease;
    private final Duration doneRetention;
    private final Duration deadRetention;

    public InboundWebhookProcessor(MongoTemplate mongoTemplate,
                                   List<InboundWebhookHandler> handlers,
                                   @Value("${integration.webhook.max-attempts:8}") int maxAttempts,
                                   @Value("${integration.webhook.retry-base:PT1M}") Duration retryBase,
                                   @Value("${integration.webhook.retry-max:PT6H}") Duration retryMax,
                                   @Value("${integration.webhook.lease:PT10M}") Duration lease,
                                   @Value("${integration.webhook.done-retention:P7D}") Duration doneRetention,
                                   @Value("${integration.webhook.dead-retention:P30D}") Duration deadRetention) {
        this.mongoTemplate = mongoTemplate;
        this.handlers = handlers.stream()
                .collect(Collectors.toMap(InboundWebhookHandler::provider, Function.identity()));
        this.maxAttempts = maxAttempts;
        this.retryBase = retryBase;
        this.retryMax = retryMax;
        this.lease = lease;
        this.doneRetention = doneRetention;
        this.deadRetention = deadRetention;
    }

    /** Processes the event off the request thread (the webhook has already been acknowledged). */
    @Async
    public void processAsync(String eventId) {
        process(eventId);
    }

    /**
     * Claims and processes one event. Returns false when it was not claimable (already done,
     * taken by another instance, or not due yet). Never throws: failures are recorded on the event.
     */
    public boolean process(String eventId) {
        InboundWebhookEvent event = claim(eventId);
        if (event == null) return false;
        if (event.getAttempts() > maxAttempts) {
            markDead(event, "Gave up after " + maxAttempts + " attempts (last attempt did not finish)");
            return true;
        }
        InboundWebhookHandler handler = handlers.get(event.getProvider());
        if (handler == null) {
            markDead(event, "No handler for provider " + event.getProvider());
            return true;
        }
        try {
            handler.handle(event);
            markDone(event);
        } catch (RuntimeException e) {
            markFailed(event, e);
        }
        return true;
    }

    private InboundWebhookEvent claim(String eventId) {
        Instant now = Instant.now();
        Query query = new Query(Criteria.where("_id").is(eventId)
                .and("status").in(CLAIMABLE)
                .and("nextAttemptAt").lte(now));
        Update update = new Update()
                .set("status", InboundWebhookStatus.PROCESSING)
                .set("nextAttemptAt", now.plus(lease))
                .inc("attempts", 1);
        return mongoTemplate.findAndModify(query, update,
                FindAndModifyOptions.options().returnNew(true), InboundWebhookEvent.class);
    }

    private void markDone(InboundWebhookEvent event) {
        Instant now = Instant.now();
        event.setStatus(InboundWebhookStatus.DONE);
        event.setProcessedAt(now);
        event.setNextAttemptAt(null);
        event.setLastError(null);
        event.setExpireAt(now.plus(doneRetention));
        saveOutcome(event);
    }

    private void markFailed(InboundWebhookEvent event, RuntimeException error) {
        String message = truncate(error.getClass().getSimpleName() + ": " + error.getMessage());
        if (event.getAttempts() >= maxAttempts) {
            log.warn("Webhook event {} ({} {}) failed for the last time: {}",
                    event.getId(), event.getProvider(), event.getEventType(), message);
            markDead(event, message);
            return;
        }
        Duration delay = backoff(event.getAttempts());
        log.warn("Webhook event {} ({} {}) failed (attempt {}), retrying in {}: {}",
                event.getId(), event.getProvider(), event.getEventType(), event.getAttempts(), delay, message);
        event.setStatus(InboundWebhookStatus.FAILED);
        event.setLastError(message);
        event.setNextAttemptAt(Instant.now().plus(delay));
        saveOutcome(event);
    }

    private void markDead(InboundWebhookEvent event, String reason) {
        Instant now = Instant.now();
        event.setStatus(InboundWebhookStatus.DEAD);
        event.setLastError(truncate(reason));
        event.setProcessedAt(now);
        event.setNextAttemptAt(null);
        event.setExpireAt(now.plus(deadRetention));
        saveOutcome(event);
    }

    /**
     * Writes the processing outcome without re-sending the payload: only the fields a mark* method
     * changes (plus {@code attempts}, as a full save would) are written. Null values are unset, as
     * a full save leaves null properties out of the document.
     */
    private void saveOutcome(InboundWebhookEvent event) {
        Update update = new Update()
                .set("status", event.getStatus())
                .set("attempts", event.getAttempts());
        setOrUnset(update, "nextAttemptAt", event.getNextAttemptAt());
        setOrUnset(update, "lastError", event.getLastError());
        setOrUnset(update, "processedAt", event.getProcessedAt());
        setOrUnset(update, "expireAt", event.getExpireAt());
        mongoTemplate.updateFirst(new Query(Criteria.where("_id").is(event.getId())), update,
                InboundWebhookEvent.class);
    }

    private static void setOrUnset(Update update, String field, Object value) {
        if (value == null) {
            update.unset(field);
        } else {
            update.set(field, value);
        }
    }

    /** {@code retryBase * 2^(attempts-1)}, capped at {@code retryMax}. */
    Duration backoff(int attempts) {
        int exponent = Math.max(0, Math.min(attempts - 1, 20));
        Duration delay = retryBase.multipliedBy(1L << exponent);
        return delay.compareTo(retryMax) > 0 ? retryMax : delay;
    }

    private static String truncate(String message) {
        if (message == null) return null;
        return message.length() <= MAX_ERROR_LENGTH ? message : message.substring(0, MAX_ERROR_LENGTH);
    }
}
