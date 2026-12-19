package com.koval.trainingplannerbackend.chat;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

class ChatSseBroadcasterTest {

    @Test
    void broadcast_withBroker_publishesOnceForAllRecipientsAndSkipsLocalDelivery() throws Exception {
        ChatBrokerPublisher publisher = mock(ChatBrokerPublisher.class);
        AtomicInteger localSends = new AtomicInteger();
        ChatSseBroadcaster broadcaster = new ChatSseBroadcaster(
                new ObjectMapper(), Optional.of(publisher), task -> localSends.incrementAndGet());
        broadcaster.register("alice");

        broadcaster.broadcast(List.of("alice", "bob"), "chat_message", Map.of("id", "m1"));

        ArgumentCaptor<ChatBroadcastMessage> sent = ArgumentCaptor.forClass(ChatBroadcastMessage.class);
        verify(publisher).publish(sent.capture());
        assertThat(sent.getValue().userIds()).containsExactly("alice", "bob");
        assertThat(sent.getValue().eventName()).isEqualTo("chat_message");
        assertThat(new ObjectMapper().readTree(sent.getValue().payloadJson()).get("id").asText()).isEqualTo("m1");
        // Delivery happens when the broker relays the event back to each instance.
        assertThat(localSends).hasValue(0);
    }

    @Test
    void broadcast_withoutBroker_deliversOnlyToLocalStreamsOfRecipients() {
        AtomicInteger localSends = new AtomicInteger();
        ChatSseBroadcaster broadcaster = new ChatSseBroadcaster(
                new ObjectMapper(), Optional.empty(), task -> localSends.incrementAndGet());
        broadcaster.register("alice");
        broadcaster.register("alice");
        broadcaster.register("carol");

        broadcaster.broadcast(List.of("alice", "bob"), "chat_message", Map.of("id", "m1"));

        assertThat(localSends).hasValue(2);
    }

    @Test
    void broadcastLocal_relayedEvent_reachesEveryStreamOfTheListedUsers() {
        AtomicInteger localSends = new AtomicInteger();
        ChatSseBroadcaster broadcaster = new ChatSseBroadcaster(
                new ObjectMapper(), Optional.of(mock(ChatBrokerPublisher.class)), task -> localSends.incrementAndGet());
        broadcaster.register("alice");
        broadcaster.register("bob");

        broadcaster.broadcastLocal(List.of("alice", "bob", "nobody"), "chat_message_updated", "{}");

        assertThat(localSends).hasValue(2);
        assertThat(broadcaster.openStreamCount("alice")).isEqualTo(1);
    }

    @Test
    void register_overThePerUserCap_closesTheOldestStream() {
        ChatSseBroadcaster broadcaster = new ChatSseBroadcaster(new ObjectMapper(), Optional.empty(), Runnable::run);
        for (int i = 0; i < ChatSseBroadcaster.MAX_STREAMS_PER_USER + 3; i++) {
            broadcaster.register("alice");
        }
        broadcaster.register("bob");

        assertThat(broadcaster.openStreamCount("alice")).isEqualTo(ChatSseBroadcaster.MAX_STREAMS_PER_USER);
        assertThat(broadcaster.openStreamCount("bob")).isEqualTo(1);
    }
}
