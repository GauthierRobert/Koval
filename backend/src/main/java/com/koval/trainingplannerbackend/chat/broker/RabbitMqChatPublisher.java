package com.koval.trainingplannerbackend.chat.broker;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.chat.ChatBroadcastMessage;
import com.koval.trainingplannerbackend.chat.ChatBrokerPublisher;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "chat.broker.type", havingValue = "rabbitmq")
public class RabbitMqChatPublisher implements ChatBrokerPublisher {

    private static final Logger log = LoggerFactory.getLogger(RabbitMqChatPublisher.class);

    private final RabbitTemplate rabbitTemplate;
    private final ObjectMapper objectMapper;

    public RabbitMqChatPublisher(RabbitTemplate rabbitTemplate, ObjectMapper objectMapper) {
        this.rabbitTemplate = rabbitTemplate;
        this.objectMapper = objectMapper;
    }

    @Override
    public void publish(ChatBroadcastMessage message) {
        try {
            rabbitTemplate.convertAndSend(RabbitMqChatConfig.FANOUT_EXCHANGE, "",
                    objectMapper.writeValueAsString(message));
        } catch (Exception e) {
            log.error("Failed to publish chat event to RabbitMQ: {}", e.getMessage(), e);
        }
    }
}
