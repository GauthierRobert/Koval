package com.koval.trainingplannerbackend.club.feed.broker;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.api.gax.rpc.AlreadyExistsException;
import com.google.cloud.pubsub.v1.AckReplyConsumer;
import com.google.cloud.pubsub.v1.MessageReceiver;
import com.google.cloud.pubsub.v1.Subscriber;
import com.google.cloud.pubsub.v1.SubscriptionAdminClient;
import com.google.protobuf.Duration;
import com.google.pubsub.v1.ExpirationPolicy;
import com.google.pubsub.v1.ProjectSubscriptionName;
import com.google.pubsub.v1.PubsubMessage;
import com.google.pubsub.v1.Subscription;
import com.google.pubsub.v1.TopicName;
import com.koval.trainingplannerbackend.club.feed.ClubFeedBroadcastMessage;
import com.koval.trainingplannerbackend.club.feed.ClubFeedSseBroadcaster;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.io.IOException;

/**
 * Receives club feed events published by any instance and relays them to this instance's SSE
 * clients. Each instance owns an ephemeral subscription (auto-deleted after a day without use if
 * shutdown cleanup is missed).
 *
 * <p>The subscription is created and the subscriber started in a background thread once the
 * application is ready: these are Google API round trips (credentials, channel, CreateSubscription)
 * that would otherwise delay every cold start. Feed events published in the first second of an
 * instance's life are not relayed to it; clients reload the feed on reconnect.
 */
@Component
@ConditionalOnProperty(name = "club-feed.broker.type", havingValue = "pubsub")
public class PubSubFeedConsumer {

    private static final Logger log = LoggerFactory.getLogger(PubSubFeedConsumer.class);
    private static final long SUBSCRIPTION_TTL_SECONDS = 86_400;

    private final ProjectSubscriptionName subscriptionName;
    private final TopicName topicName;
    private final ClubFeedSseBroadcaster broadcaster;
    private final ObjectMapper objectMapper;
    private volatile SubscriptionAdminClient adminClient;
    private volatile Subscriber subscriber;
    private volatile boolean stopped;

    public PubSubFeedConsumer(ProjectSubscriptionName clubFeedSubscriptionName,
                              TopicName clubFeedTopicName,
                              ClubFeedSseBroadcaster broadcaster,
                              ObjectMapper objectMapper) {
        this.subscriptionName = clubFeedSubscriptionName;
        this.topicName = clubFeedTopicName;
        this.broadcaster = broadcaster;
        this.objectMapper = objectMapper;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onApplicationReady() {
        Thread.ofVirtual().name("pubsub-feed-consumer").start(this::start);
    }

    private synchronized void start() {
        if (stopped) return;
        try {
            adminClient = SubscriptionAdminClient.create();
            createSubscription();
            subscriber = Subscriber.newBuilder(subscriptionName, this::receive).build();
            subscriber.startAsync();
            log.info("Pub/Sub subscriber starting async on: {}", subscriptionName);
        } catch (IOException | RuntimeException e) {
            log.error("Could not start the club feed Pub/Sub subscriber: {}", e.getMessage(), e);
        }
    }

    private void createSubscription() {
        Subscription subscription = Subscription.newBuilder()
                .setName(subscriptionName.toString())
                .setTopic(topicName.toString())
                .setAckDeadlineSeconds(10)
                .setExpirationPolicy(ExpirationPolicy.newBuilder()
                        .setTtl(Duration.newBuilder().setSeconds(SUBSCRIPTION_TTL_SECONDS).build())
                        .build())
                .build();
        try {
            adminClient.createSubscription(subscription);
            log.info("Created ephemeral Pub/Sub subscription: {}", subscriptionName.getSubscription());
        } catch (AlreadyExistsException e) {
            log.debug("Pub/Sub subscription already exists: {}", subscriptionName.getSubscription());
        }
    }

    private void receive(PubsubMessage message, AckReplyConsumer consumer) {
        try {
            String json = message.getData().toStringUtf8();
            ClubFeedBroadcastMessage feedMessage = objectMapper.readValue(json, ClubFeedBroadcastMessage.class);

            log.debug("Received feed event from Pub/Sub: clubId={}, event={}",
                    feedMessage.clubId(), feedMessage.eventName());

            broadcaster.broadcastLocal(
                    feedMessage.clubId(),
                    feedMessage.eventName(),
                    feedMessage.payloadJson());

            consumer.ack();
        } catch (Exception e) {
            log.error("Failed to process Pub/Sub message: {}", e.getMessage(), e);
            consumer.nack();
        }
    }

    @PreDestroy
    public synchronized void stop() {
        stopped = true;
        if (subscriber != null) {
            subscriber.stopAsync().awaitTerminated();
            log.info("Pub/Sub subscriber stopped");
        }
        if (adminClient != null) {
            try {
                adminClient.deleteSubscription(subscriptionName);
                log.info("Deleted Pub/Sub subscription: {}", subscriptionName.getSubscription());
            } catch (Exception e) {
                log.warn("Failed to delete Pub/Sub subscription {}: {}",
                        subscriptionName.getSubscription(), e.getMessage());
            } finally {
                adminClient.close();
            }
        }
    }
}
