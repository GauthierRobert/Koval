package com.koval.trainingplannerbackend.integration.webhook;

import com.koval.trainingplannerbackend.config.ScheduledJobLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

/**
 * Re-processes stored webhook events whose processing failed, never ran (instance stopped right
 * after the ack, async queue lost) or did not finish within its lease. Every
 * {@code integration.webhook.retry-interval} (default 2 min) one instance takes up to
 * {@value #BATCH_SIZE} due events; {@link InboundWebhookProcessor} claims each one atomically.
 */
@Component
public class InboundWebhookRetryJob {

    private static final Logger log = LoggerFactory.getLogger(InboundWebhookRetryJob.class);
    static final int BATCH_SIZE = 100;

    private final MongoTemplate mongoTemplate;
    private final InboundWebhookProcessor processor;
    private final ScheduledJobLock jobLock;

    public InboundWebhookRetryJob(MongoTemplate mongoTemplate,
                                  InboundWebhookProcessor processor,
                                  ScheduledJobLock jobLock) {
        this.mongoTemplate = mongoTemplate;
        this.processor = processor;
        this.jobLock = jobLock;
    }

    @Scheduled(fixedDelayString = "${integration.webhook.retry-interval:PT2M}",
            initialDelayString = "${integration.webhook.retry-initial-delay:PT1M}")
    public void retryDue() {
        jobLock.runExclusively("inbound-webhook-retry", Duration.ofMinutes(1), this::runOnce);
    }

    int runOnce() {
        int processed = 0;
        for (String eventId : dueEventIds(Instant.now())) {
            try {
                if (processor.process(eventId)) processed++;
            } catch (RuntimeException e) {
                log.warn("Retry of webhook event {} failed: {}", eventId, e.getMessage());
            }
        }
        if (processed > 0) log.info("Re-processed {} stored webhook events", processed);
        return processed;
    }

    /**
     * Ids of the events due for (re)processing, oldest first (served by
     * {@code status_next_attempt_idx}). Only ids are read: each event is claimed and loaded again
     * by {@link InboundWebhookProcessor#process}, so the payloads are not fetched twice.
     */
    private List<String> dueEventIds(Instant now) {
        Query query = new Query(Criteria.where("status").in(InboundWebhookProcessor.CLAIMABLE)
                .and("nextAttemptAt").lte(now))
                .with(Sort.by(Sort.Direction.ASC, "nextAttemptAt"))
                .limit(BATCH_SIZE);
        query.fields().include("_id");
        return mongoTemplate.find(query, InboundWebhookEvent.class).stream()
                .map(InboundWebhookEvent::getId)
                .toList();
    }
}
