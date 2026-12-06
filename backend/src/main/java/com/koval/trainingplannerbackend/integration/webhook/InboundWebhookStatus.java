package com.koval.trainingplannerbackend.integration.webhook;

/** Lifecycle of an {@link InboundWebhookEvent}. */
public enum InboundWebhookStatus {
    /** Stored, not processed yet. */
    PENDING,
    /** Claimed by an instance; {@code nextAttemptAt} is the lease end, after which it can be taken again. */
    PROCESSING,
    /** Processed (or ignored on purpose). Removed by the TTL index after the retention period. */
    DONE,
    /** Last attempt failed; retried at {@code nextAttemptAt}. */
    FAILED,
    /** Gave up after the maximum number of attempts. Kept for inspection until the TTL removes it. */
    DEAD
}
