package com.koval.trainingplannerbackend.chat.broker;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.api.gax.rpc.AlreadyExistsException;
import com.google.cloud.pubsub.v1.AckReplyConsumer;
import com.google.cloud.pubsub.v1.Subscriber;
import com.google.cloud.pubsub.v1.SubscriptionAdminClient;
import com.google.protobuf.Duration;
import com.google.pubsub.v1.ExpirationPolicy;
import com.google.pubsub.v1.ProjectSubscriptionName;
import com.google.pubsub.v1.PubsubMessage;
import com.google.pubsub.v1.Subscription;
import com.google.pubsub.v1.TopicName;
import com.koval.trainingplannerbackend.chat.ChatBroadcastMessage;
import com.koval.trainingplannerbackend.chat.ChatSseBroadcaster;
import com.koval.trainingplannerbackend.club.feed.broker.PubSubNativeHints;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.annotation.ImportRuntimeHints;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.util.UUID;

/**
 * Receives chat events published by any instance and relays them to the SSE streams this instance
 * holds. Mirrors the club feed consumer: an ephemeral per-instance subscription (expires after a
 * day unused if shutdown cleanup is missed), created in a background thread once the application is
 * ready so Google API round trips never delay a cold start. Messages published in the first second
 * of an instance's life are not relayed to it; clients reload the room on reconnect.
 */
@Component
@ConditionalOnProperty(name = "chat.broker.type", havingValue = "pubsub")
@ImportRuntimeHints(PubSubNativeHints.class)
public class PubSubChatConsumer {

    private static final Logger log = LoggerFactory.getLogger(PubSubChatConsumer.class);
    private static final long SUBSCRIPTION_TTL_SECONDS = 86_400;

    private final TopicName topicName;
    private final ProjectSubscriptionName subscriptionName;
    private final ChatSseBroadcaster broadcaster;
    private final ObjectMapper objectMapper;
    private volatile SubscriptionAdminClient adminClient;
    private volatile Subscriber subscriber;
    private volatile boolean stopped;

    public PubSubChatConsumer(@Value("${chat.broker.pubsub.project-id}") String projectId,
                              @Value("${chat.broker.pubsub.topic:chat-events}") String topicId,
                              ChatSseBroadcaster broadcaster,
                              ObjectMapper objectMapper) {
        this.topicName = TopicName.of(projectId, topicId);
        this.subscriptionName = ProjectSubscriptionName.of(projectId,
                "chat-" + UUID.randomUUID().toString().substring(0, 8));
        this.broadcaster = broadcaster;
        this.objectMapper = objectMapper;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onApplicationReady() {
        Thread.ofVirtual().name("pubsub-chat-consumer").start(this::start);
    }

    private synchronized void start() {
        if (stopped) return;
        try {
            adminClient = SubscriptionAdminClient.create();
            createSubscription();
            subscriber = Subscriber.newBuilder(subscriptionName, this::receive).build();
            subscriber.startAsync();
            log.info("Chat Pub/Sub subscriber starting on: {}", subscriptionName);
        } catch (IOException | RuntimeException e) {
            log.error("Could not start the chat Pub/Sub subscriber: {}", e.getMessage(), e);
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
        } catch (AlreadyExistsException e) {
            log.debug("Chat Pub/Sub subscription already exists: {}", subscriptionName.getSubscription());
        }
    }

    private void receive(PubsubMessage message, AckReplyConsumer consumer) {
        try {
            ChatBroadcastMessage chatMessage = objectMapper.readValue(
                    message.getData().toStringUtf8(), ChatBroadcastMessage.class);
            broadcaster.broadcastLocal(chatMessage.userIds(), chatMessage.eventName(), chatMessage.payloadJson());
            consumer.ack();
        } catch (Exception e) {
            // A malformed message would be redelivered forever: drop it.
            log.error("Failed to process chat Pub/Sub message: {}", e.getMessage(), e);
            consumer.ack();
        }
    }

    @PreDestroy
    public synchronized void stop() {
        stopped = true;
        if (subscriber != null) {
            subscriber.stopAsync().awaitTerminated();
        }
        if (adminClient != null) {
            try {
                adminClient.deleteSubscription(subscriptionName);
            } catch (Exception e) {
                log.warn("Failed to delete chat Pub/Sub subscription {}: {}",
                        subscriptionName.getSubscription(), e.getMessage());
            } finally {
                adminClient.close();
            }
        }
    }
}
