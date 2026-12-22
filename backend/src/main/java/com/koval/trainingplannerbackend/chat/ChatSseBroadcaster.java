package com.koval.trainingplannerbackend.chat;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executor;

/**
 * Per-user SSE fan-out for chat events.
 *
 * Keyed by {@code userId} (not roomId), so a single connection covers every room
 * a user is in — the client does not need to re-subscribe when switching rooms,
 * and we avoid an N-connections-per-user multiplier.
 *
 * A scheduled heartbeat every 30 seconds keeps connections alive across proxies
 * and detects stale emitters early (the send fails → emitter is cleaned up).
 *
 * Follows the {@code ClubFeedSseBroadcaster} pattern: with several instances (Cloud Run) a user's
 * stream may live on another instance than the one handling the post, so events go through the
 * {@link ChatBrokerPublisher} ({@code chat.broker.type}: pubsub, rabbitmq) when one is configured,
 * and are delivered in-process otherwise (local dev, tests).
 */
@Component
public class ChatSseBroadcaster {

    private static final Logger log = LoggerFactory.getLogger(ChatSseBroadcaster.class);

    /** Cap how long a single emitter can stay open. Clients reconnect after this. */
    private static final long EMITTER_TIMEOUT_MS = Duration.ofMinutes(30).toMillis();

    /**
     * Most streams one user may hold open on this instance. Opening another closes the
     * oldest, so a client cannot pile up long-lived connections. Kept well above the tabs and
     * devices a person really uses: clients reconnect when a stream closes, so a low cap would make
     * tabs evict each other in a loop.
     */
    static final int MAX_STREAMS_PER_USER = 10;

    private final ConcurrentHashMap<String, CopyOnWriteArrayList<SseEmitter>> emitters = new ConcurrentHashMap<>();
    private final ObjectMapper objectMapper;
    private final Optional<ChatBrokerPublisher> brokerPublisher;
    private final Executor sseExecutor;

    public ChatSseBroadcaster(ObjectMapper objectMapper,
                              Optional<ChatBrokerPublisher> brokerPublisher,
                              @Qualifier("sseExecutor") Executor sseExecutor) {
        this.objectMapper = objectMapper;
        this.brokerPublisher = brokerPublisher;
        this.sseExecutor = sseExecutor;
    }

    public SseEmitter register(String userId) {
        SseEmitter emitter = new SseEmitter(EMITTER_TIMEOUT_MS);
        // Atomic per key with removeEmitter: the add can never land in a list just dropped from the map.
        List<SseEmitter> evicted = new ArrayList<>();
        emitters.compute(userId, (k, list) -> {
            CopyOnWriteArrayList<SseEmitter> target = list != null ? list : new CopyOnWriteArrayList<>();
            while (target.size() >= MAX_STREAMS_PER_USER) {
                evicted.add(target.removeFirst());
            }
            target.add(emitter);
            return target;
        });
        // Completed outside compute(): completion callbacks call removeEmitter on the same key.
        for (SseEmitter old : evicted) {
            try {
                old.complete();
            } catch (Exception ignored) {
                // Emitter may already be completed.
            }
        }
        emitter.onCompletion(() -> removeEmitter(userId, emitter));
        emitter.onTimeout(() -> removeEmitter(userId, emitter));
        emitter.onError(e -> removeEmitter(userId, emitter));

        try {
            emitter.send(SseEmitter.event().name("connected").data("ok"));
        } catch (Exception e) {
            removeEmitter(userId, emitter);
        }
        return emitter;
    }

    /**
     * Serialize once and push an event to every connection of {@code userIds}: through the broker
     * when one is configured (each instance then delivers to the streams it holds), else in-process.
     */
    public void broadcast(Collection<String> userIds, String eventName, Object payload) {
        if (userIds == null || userIds.isEmpty()) return;

        String json;
        try {
            json = objectMapper.writeValueAsString(payload);
        } catch (Exception e) {
            log.error("Failed to serialize chat SSE payload: {}", e.getMessage());
            return;
        }

        if (brokerPublisher.isPresent()) {
            brokerPublisher.get().publish(new ChatBroadcastMessage(List.copyOf(userIds), eventName, json));
        } else {
            broadcastLocal(userIds, eventName, json);
        }
    }

    /** Push a pre-serialized payload to the streams this instance holds for {@code userIds}. */
    public void broadcastLocal(Collection<String> userIds, String eventName, String json) {
        if (userIds == null) return;
        for (String userId : userIds) {
            var list = emitters.get(userId);
            if (list == null || list.isEmpty()) continue;
            for (SseEmitter emitter : list) {
                sseExecutor.execute(() -> sendOrDrop(userId, emitter, eventName, json));
            }
        }
    }

    /** Number of open local streams for a user (for tests and diagnostics). */
    int openStreamCount(String userId) {
        var list = emitters.get(userId);
        return list == null ? 0 : list.size();
    }

    /**
     * Send a lightweight heartbeat to every connected emitter every 30 seconds.
     * Proxies/load-balancers often close idle connections; the heartbeat keeps
     * them alive. Failed sends trigger cleanup of stale emitters.
     *
     * Sends run on the {@code sseExecutor} so a single broken socket can't
     * raise an exception out of the scheduler thread (which is what was
     * surfacing client-abort IOExceptions to the global exception handler).
     */
    @Scheduled(fixedRate = 30_000)
    public void heartbeat() {
        emitters.forEach((userId, list) -> {
            if (list.isEmpty()) return;
            for (SseEmitter emitter : list) {
                sseExecutor.execute(() -> sendOrDrop(userId, emitter, "heartbeat", ""));
            }
        });
    }

    private void sendOrDrop(String userId, SseEmitter emitter, String eventName, String data) {
        try {
            emitter.send(SseEmitter.event().name(eventName).data(data));
        } catch (Exception e) {
            // Closed connection, slow client that filled the buffer, etc.
            removeEmitter(userId, emitter);
            try {
                emitter.completeWithError(e);
            } catch (Exception ignored) {
                // Emitter may already be completed.
            }
        }
    }

    private void removeEmitter(String userId, SseEmitter emitter) {
        // Remove + drop-if-empty atomically, so a concurrent register() for the same user is never lost.
        emitters.computeIfPresent(userId, (k, list) -> {
            list.remove(emitter);
            return list.isEmpty() ? null : list;
        });
    }
}
