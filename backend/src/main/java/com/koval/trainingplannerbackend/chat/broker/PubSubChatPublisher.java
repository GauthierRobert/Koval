package com.koval.trainingplannerbackend.chat.broker;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.cloud.pubsub.v1.Publisher;
import com.google.protobuf.ByteString;
import com.google.pubsub.v1.PubsubMessage;
import com.google.pubsub.v1.TopicName;
import com.koval.trainingplannerbackend.chat.ChatBroadcastMessage;
import com.koval.trainingplannerbackend.chat.ChatBrokerPublisher;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.io.IOException;

/**
 * Publishes chat events to the {@code chat.broker.pubsub.topic} topic. The Google publisher is built
 * on the first published message (it resolves credentials), never on the startup path. It is kept
 * private (not a bean) so it never competes with the club feed's {@code Publisher} bean by type.
 */
@Component
@ConditionalOnProperty(name = "chat.broker.type", havingValue = "pubsub")
public class PubSubChatPublisher implements ChatBrokerPublisher {

    private static final Logger log = LoggerFactory.getLogger(PubSubChatPublisher.class);

    private final TopicName topicName;
    private final ObjectMapper objectMapper;
    private volatile Publisher publisher;

    public PubSubChatPublisher(@Value("${chat.broker.pubsub.project-id}") String projectId,
                               @Value("${chat.broker.pubsub.topic:chat-events}") String topicId,
                               ObjectMapper objectMapper) {
        this.topicName = TopicName.of(projectId, topicId);
        this.objectMapper = objectMapper;
    }

    @Override
    public void publish(ChatBroadcastMessage message) {
        try {
            PubsubMessage pubsubMessage = PubsubMessage.newBuilder()
                    .setData(ByteString.copyFromUtf8(objectMapper.writeValueAsString(message)))
                    .putAttributes("eventName", message.eventName())
                    .build();
            publisher().publish(pubsubMessage);
        } catch (Exception e) {
            log.error("Failed to publish chat event to Pub/Sub: {}", e.getMessage(), e);
        }
    }

    private Publisher publisher() throws IOException {
        Publisher p = publisher;
        if (p == null) {
            synchronized (this) {
                p = publisher;
                if (p == null) {
                    p = Publisher.newBuilder(topicName).build();
                    publisher = p;
                }
            }
        }
        return p;
    }

    @PreDestroy
    public void shutdown() {
        Publisher p = publisher;
        if (p != null) {
            p.shutdown();
        }
    }
}
