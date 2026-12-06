package com.koval.trainingplannerbackend.chat;

/**
 * Fans chat events out to every backend instance (each holds its own users' SSE streams). Absent
 * when {@code chat.broker.type} is {@code none}: {@link ChatSseBroadcaster} then delivers in-process.
 */
public interface ChatBrokerPublisher {
    void publish(ChatBroadcastMessage message);
}
