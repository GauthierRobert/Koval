package com.koval.trainingplannerbackend.integration.webhook;

import com.koval.trainingplannerbackend.config.ScheduledJobLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;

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

    private final InboundWebhookRepository repository;
    private final InboundWebhookProcessor processor;
    private final ScheduledJobLock jobLock;

    public InboundWebhookRetryJob(InboundWebhookRepository repository,
                                  InboundWebhookProcessor processor,
                                  ScheduledJobLock jobLock) {
        this.repository = repository;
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
        for (InboundWebhookEvent event : repository
                .findByStatusInAndNextAttemptAtLessThanEqualOrderByNextAttemptAtAsc(
                        InboundWebhookProcessor.CLAIMABLE, Instant.now(), PageRequest.of(0, BATCH_SIZE))) {
            try {
                if (processor.process(event.getId())) processed++;
            } catch (RuntimeException e) {
                log.warn("Retry of webhook event {} failed: {}", event.getId(), e.getMessage());
            }
        }
        if (processed > 0) log.info("Re-processed {} stored webhook events", processed);
        return processed;
    }
}
