package com.koval.trainingplannerbackend.integration.webhook;

import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

/** Stored inbound webhook notifications. */
public interface InboundWebhookRepository extends MongoRepository<InboundWebhookEvent, String> {

    Optional<InboundWebhookEvent> findByDedupeKey(String dedupeKey);

    /** Events due for (re)processing, oldest first (served by {@code status_next_attempt_idx}). */
    List<InboundWebhookEvent> findByStatusInAndNextAttemptAtLessThanEqualOrderByNextAttemptAtAsc(
            Collection<InboundWebhookStatus> statuses, Instant now, Pageable pageable);
}
