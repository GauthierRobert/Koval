package com.koval.trainingplannerbackend.chat.broker;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.chat.ChatBroadcastMessage;
import com.koval.trainingplannerbackend.chat.ChatSseBroadcaster;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "chat.broker.type", havingValue = "rabbitmq")
public class RabbitMqChatConsumer {

    private static final Logger log = LoggerFactory.getLogger(RabbitMqChatConsumer.class);

    private final ChatSseBroadcaster broadcaster;
    private final ObjectMapper objectMapper;

    public RabbitMqChatConsumer(ChatSseBroadcaster broadcaster, ObjectMapper objectMapper) {
        this.broadcaster = broadcaster;
        this.objectMapper = objectMapper;
    }

    @RabbitListener(queues = "#{chatInstanceQueue.name}")
    public void onMessage(String json) {
        try {
            ChatBroadcastMessage message = objectMapper.readValue(json, ChatBroadcastMessage.class);
            broadcaster.broadcastLocal(message.userIds(), message.eventName(), message.payloadJson());
        } catch (Exception e) {
            log.error("Failed to process chat event from RabbitMQ: {}", e.getMessage(), e);
        }
    }
}
