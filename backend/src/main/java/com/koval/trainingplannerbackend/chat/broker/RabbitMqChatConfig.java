package com.koval.trainingplannerbackend.chat.broker;

import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.FanoutExchange;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.QueueBuilder;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * RabbitMQ fan-out for chat events: one exclusive, auto-deleted queue per instance bound to a
 * fanout exchange. Messages travel as JSON strings, so this works whatever message converter the
 * club feed registers.
 */
@Configuration
@ConditionalOnProperty(name = "chat.broker.type", havingValue = "rabbitmq")
public class RabbitMqChatConfig {

    public static final String FANOUT_EXCHANGE = "chat-fanout";

    @Bean
    FanoutExchange chatFanoutExchange() {
        return new FanoutExchange(FANOUT_EXCHANGE);
    }

    @Bean
    Queue chatInstanceQueue() {
        return QueueBuilder.nonDurable().autoDelete().exclusive().build();
    }

    @Bean
    Binding chatInstanceBinding(Queue chatInstanceQueue, FanoutExchange chatFanoutExchange) {
        return BindingBuilder.bind(chatInstanceQueue).to(chatFanoutExchange);
    }
}
