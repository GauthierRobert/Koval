package com.koval.trainingplannerbackend.club.feed;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipEndedEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executor;

@Component
public class ClubFeedSseBroadcaster {

    private static final Logger log = LoggerFactory.getLogger(ClubFeedSseBroadcaster.class);

    /** Cap how long a single emitter can stay open. Clients reconnect after this. */
    private static final long EMITTER_TIMEOUT_MS = Duration.ofMinutes(30).toMillis();

    /**
     * Most streams one user may hold open for one club on this instance. Opening another closes the
     * oldest, so a client cannot pile up long-lived connections. Kept well above the tabs and
     * devices a person really uses: clients reconnect when a stream closes, so a low cap would make
     * tabs evict each other in a loop.
     */
    static final int MAX_STREAMS_PER_USER = 10;

    /** An open feed stream and the user it was opened for (so it can be closed on removal). */
    private record Subscription(String userId, SseEmitter emitter) {}

    private final ConcurrentHashMap<String, CopyOnWriteArrayList<Subscription>> emitters = new ConcurrentHashMap<>();
    private final ObjectMapper objectMapper;
    private final Optional<ClubFeedBrokerPublisher> brokerPublisher;
    private final Executor sseExecutor;

    public ClubFeedSseBroadcaster(ObjectMapper objectMapper,
                                  Optional<ClubFeedBrokerPublisher> brokerPublisher,
                                  @Qualifier("sseExecutor") Executor sseExecutor) {
        this.objectMapper = objectMapper;
        this.brokerPublisher = brokerPublisher;
        this.sseExecutor = sseExecutor;
    }

    public SseEmitter register(String clubId, String userId) {
        SseEmitter emitter = new SseEmitter(EMITTER_TIMEOUT_MS);
        // Atomic per key with removeEmitter: the add can never land in a list just dropped from the map.
        List<Subscription> evicted = new ArrayList<>();
        emitters.compute(clubId, (k, list) -> {
            CopyOnWriteArrayList<Subscription> target = list != null ? list : new CopyOnWriteArrayList<>();
            List<Subscription> mine = target.stream().filter(sub -> sub.userId().equals(userId)).toList();
            for (int i = 0; i <= mine.size() - MAX_STREAMS_PER_USER; i++) {
                evicted.add(mine.get(i));
            }
            target.removeAll(evicted);
            target.add(new Subscription(userId, emitter));
            return target;
        });
        // Completed outside compute(): completion callbacks call removeEmitter on the same key.
        evicted.forEach(sub -> completeQuietly(sub.emitter()));
        emitter.onCompletion(() -> removeEmitter(clubId, emitter));
        emitter.onTimeout(() -> removeEmitter(clubId, emitter));
        emitter.onError(e -> removeEmitter(clubId, emitter));

        // Send initial heartbeat so the client knows the connection is alive
        try {
            emitter.send(SseEmitter.event().name("connected").data("ok"));
        } catch (Exception e) {
            removeEmitter(clubId, emitter);
        }

        return emitter;
    }

    /**
     * Serialize payload and publish: via broker if available, or directly to local emitters.
     */
    public void broadcast(String clubId, String eventName, Object payload) {
        String json;
        try {
            json = objectMapper.writeValueAsString(payload);
        } catch (Exception e) {
            log.error("Failed to serialize SSE payload: {}", e.getMessage());
            return;
        }

        if (brokerPublisher.isPresent()) {
            brokerPublisher.get().publish(new ClubFeedBroadcastMessage(clubId, eventName, json));
        } else {
            broadcastLocal(clubId, eventName, json);
        }
    }

    /**
     * Push a pre-serialized JSON payload to all local SSE emitters for a club.
     * Each emitter's send happens on the {@code sseExecutor} so a single slow or
     * stuck client cannot block the rest of the fan-out (or the caller thread).
     */
    public void broadcastLocal(String clubId, String eventName, String json) {
        var list = emitters.get(clubId);
        if (list == null || list.isEmpty()) return;

        for (Subscription sub : list) {
            SseEmitter emitter = sub.emitter();
            sseExecutor.execute(() -> {
                try {
                    emitter.send(SseEmitter.event().name(eventName).data(json));
                } catch (Exception e) {
                    // Drop the emitter on any send failure (closed connection, slow client
                    // that filled the response buffer, etc.). onError is fired by SseEmitter
                    // itself when we complete it with an exception.
                    removeEmitter(clubId, emitter);
                    try {
                        emitter.completeWithError(e);
                    } catch (Exception ignored) {
                        // Emitter may already be completed.
                    }
                }
            });
        }
    }

    /**
     * Periodic heartbeat + empty-list reap. The heartbeat send forces a TCP write,
     * which is what surfaces silent client disconnects (close on the network rather
     * than via the browser) — failure routes through {@code removeEmitter} via the
     * onError callback. The trailing pass drops any club entries whose list went
     * empty between heartbeats so the map cannot grow unbounded over a long uptime.
     */
    @Scheduled(fixedRate = 60_000)
    public void heartbeatAndReap() {
        emitters.forEach((clubId, list) -> {
            for (Subscription sub : list) {
                SseEmitter emitter = sub.emitter();
                sseExecutor.execute(() -> {
                    try {
                        emitter.send(SseEmitter.event().name("heartbeat").data(""));
                    } catch (Exception e) {
                        removeEmitter(clubId, emitter);
                        try { emitter.completeWithError(e); } catch (Exception ignored) {}
                    }
                });
            }
        });
        for (String clubId : emitters.keySet()) {
            emitters.computeIfPresent(clubId, (k, list) -> list.isEmpty() ? null : list);
        }
    }

    /** A user who left or was removed from a club must stop receiving its live feed. */
    @EventListener
    public void onMembershipEnded(ClubMembershipEndedEvent event) {
        closeForUser(event.clubId(), event.userId());
    }

    /**
     * Close every feed stream this instance holds for {@code userId} in {@code clubId}, e.g. when the
     * user leaves or is removed from the club. Streams held by other instances (broker mode) still
     * end at their {@link #EMITTER_TIMEOUT_MS} cap and cannot be reopened without active membership.
     */
    public void closeForUser(String clubId, String userId) {
        var list = emitters.get(clubId);
        if (list == null) return;
        for (Subscription sub : list) {
            if (sub.userId().equals(userId)) {
                removeEmitter(clubId, sub.emitter());
                completeQuietly(sub.emitter());
            }
        }
    }

    /** Number of open local streams for a club (for tests and diagnostics). */
    int openStreamCount(String clubId) {
        var list = emitters.get(clubId);
        return list == null ? 0 : list.size();
    }

    private static void completeQuietly(SseEmitter emitter) {
        try {
            emitter.complete();
        } catch (Exception ignored) {
            // Emitter may already be completed.
        }
    }

    private void removeEmitter(String clubId, SseEmitter emitter) {
        // Remove + drop-if-empty atomically, so a concurrent register() for the same club is never lost.
        emitters.computeIfPresent(clubId, (k, list) -> {
            list.removeIf(sub -> sub.emitter() == emitter);
            return list.isEmpty() ? null : list;
        });
    }
}
