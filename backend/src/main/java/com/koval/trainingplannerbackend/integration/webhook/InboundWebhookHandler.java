package com.koval.trainingplannerbackend.integration.webhook;

/**
 * Processes the stored webhook events of one provider. Implementations are Spring beans, found
 * by {@link #provider()}.
 *
 * <p>{@link #handle} must be idempotent: an event is processed again after a failure, and when
 * an instance stops in the middle of it. Return normally when the event needs no work (unknown
 * user, unsupported type); throw to have it retried later with back-off.
 */
public interface InboundWebhookHandler {

    /** The provider id events are stored under, e.g. {@code strava}. */
    String provider();

    void handle(InboundWebhookEvent event);
}
