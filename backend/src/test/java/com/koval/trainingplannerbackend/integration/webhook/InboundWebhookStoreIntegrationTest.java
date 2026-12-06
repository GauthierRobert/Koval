package com.koval.trainingplannerbackend.integration.webhook;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import com.koval.trainingplannerbackend.config.MongoIndexInitializer;
import org.awaitility.Awaitility;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;

import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;

/** Durable inbound webhook pipeline: store → async processing → retries with back-off → DEAD. */
@Import(InboundWebhookStoreIntegrationTest.TestHandlerConfig.class)
class InboundWebhookStoreIntegrationTest extends BaseIntegrationTest {

    static final String PROVIDER = "test-provider";

    @Autowired
    private InboundWebhookStore store;
    @Autowired
    private InboundWebhookRepository repository;
    @Autowired
    private InboundWebhookProcessor processor;
    @Autowired
    private InboundWebhookRetryJob retryJob;
    @Autowired
    private ControllableHandler handler;
    @Autowired
    private MongoIndexInitializer indexInitializer;

    @BeforeEach
    void resetHandler() {
        indexInitializer.ensureIndexes(); // the unique dedupe key and the TTL index
        handler.calls.set(0);
        handler.behaviour = event -> { };
    }

    @Test
    void accept_storesAndProcessesAsynchronously() {
        boolean stored = store.accept(new InboundWebhookStore.Event(PROVIDER, "type", "k1", "{\"a\":1}"));

        assertThat(stored).isTrue();
        Awaitility.await().atMost(Duration.ofSeconds(5)).untilAsserted(() -> {
            InboundWebhookEvent event = repository.findByDedupeKey(PROVIDER + ":k1").orElseThrow();
            assertThat(event.getStatus()).isEqualTo(InboundWebhookStatus.DONE);
            assertThat(event.getAttempts()).isEqualTo(1);
            assertThat(event.getExpireAt()).isAfter(Instant.now());
            assertThat(event.getProcessedAt()).isNotNull();
        });
        assertThat(handler.calls.get()).isEqualTo(1);
    }

    @Test
    void accept_sameDedupeKeyTwice_isStoredAndHandledOnce() {
        store.accept(new InboundWebhookStore.Event(PROVIDER, "type", "dup", "{}"));
        boolean second = store.accept(new InboundWebhookStore.Event(PROVIDER, "type", "dup", "{}"));

        assertThat(second).isFalse();
        Awaitility.await().atMost(Duration.ofSeconds(5)).untilAsserted(() ->
                assertThat(repository.findByDedupeKey(PROVIDER + ":dup").orElseThrow().getStatus())
                        .isEqualTo(InboundWebhookStatus.DONE));
        assertThat(repository.count()).isEqualTo(1);
        assertThat(handler.calls.get()).isEqualTo(1);
    }

    @Test
    void failure_isRetriedByTheJobOnceDue_thenDone() {
        handler.behaviour = event -> {
            if (handler.calls.get() == 1) throw new IllegalStateException("provider down");
        };
        store.accept(new InboundWebhookStore.Event(PROVIDER, "type", "retry", "{}"));

        Awaitility.await().atMost(Duration.ofSeconds(5)).untilAsserted(() -> {
            InboundWebhookEvent event = repository.findByDedupeKey(PROVIDER + ":retry").orElseThrow();
            assertThat(event.getStatus()).isEqualTo(InboundWebhookStatus.FAILED);
            assertThat(event.getLastError()).contains("provider down");
            assertThat(event.getNextAttemptAt()).isAfter(Instant.now());
        });

        // Not due yet: the job leaves it alone.
        assertThat(retryJob.runOnce()).isZero();

        makeDue(PROVIDER + ":retry");
        assertThat(retryJob.runOnce()).isEqualTo(1);

        InboundWebhookEvent event = repository.findByDedupeKey(PROVIDER + ":retry").orElseThrow();
        assertThat(event.getStatus()).isEqualTo(InboundWebhookStatus.DONE);
        assertThat(event.getAttempts()).isEqualTo(2);
        assertThat(event.getLastError()).isNull();
    }

    @Test
    void repeatedFailures_endDeadAfterMaxAttempts() {
        handler.behaviour = event -> { throw new IllegalStateException("always failing"); };
        InboundWebhookEvent event = repository.insert(new InboundWebhookEvent(PROVIDER, "type", PROVIDER + ":dead",
                "{}", null, Instant.now(), Instant.now()));

        for (int attempt = 1; attempt <= 8; attempt++) {
            makeDue(PROVIDER + ":dead");
            assertThat(processor.process(event.getId())).isTrue();
        }

        InboundWebhookEvent dead = repository.findById(event.getId()).orElseThrow();
        assertThat(dead.getStatus()).isEqualTo(InboundWebhookStatus.DEAD);
        assertThat(dead.getAttempts()).isEqualTo(8);
        assertThat(dead.getExpireAt()).isAfter(Instant.now().plus(Duration.ofDays(20)));
        // A DEAD event is never claimed again.
        assertThat(processor.process(event.getId())).isFalse();
    }

    @Test
    void staleProcessingLease_isTakenOverByTheRetryJob() {
        InboundWebhookEvent stuck = new InboundWebhookEvent(PROVIDER, "type", PROVIDER + ":stuck", "{}", null,
                Instant.now().minusSeconds(3600), Instant.now().minusSeconds(60));
        stuck.setStatus(InboundWebhookStatus.PROCESSING);
        stuck.setAttempts(1);
        repository.insert(stuck);

        assertThat(retryJob.runOnce()).isEqualTo(1);

        InboundWebhookEvent event = repository.findByDedupeKey(PROVIDER + ":stuck").orElseThrow();
        assertThat(event.getStatus()).isEqualTo(InboundWebhookStatus.DONE);
        assertThat(event.getAttempts()).isEqualTo(2);
    }

    @Test
    void indexes_dedupeKeyIsUniqueAndExpireAtIsTtl() {
        var indexes = mongoTemplate.indexOps(InboundWebhookEvent.class).getIndexInfo();
        assertThat(indexes).anySatisfy(i -> {
            assertThat(i.isUnique()).isTrue();
            assertThat(i.getIndexFields()).anyMatch(f -> f.getKey().equals("dedupeKey"));
        });
        assertThat(indexes).anySatisfy(i -> {
            assertThat(i.getExpireAfter()).isPresent();
            assertThat(i.getIndexFields()).anyMatch(f -> f.getKey().equals("expireAt"));
        });
    }

    @Test
    void unknownProvider_isDead() {
        InboundWebhookEvent event = repository.insert(new InboundWebhookEvent("nobody", "type", "nobody:1",
                "{}", null, Instant.now(), Instant.now()));

        processor.process(event.getId());

        assertThat(repository.findById(event.getId()).orElseThrow().getStatus()).isEqualTo(InboundWebhookStatus.DEAD);
    }

    @Test
    void backoff_doublesAndIsCapped() {
        assertThat(processor.backoff(1)).isEqualTo(Duration.ofMinutes(1));
        assertThat(processor.backoff(2)).isEqualTo(Duration.ofMinutes(2));
        assertThat(processor.backoff(4)).isEqualTo(Duration.ofMinutes(8));
        assertThat(processor.backoff(30)).isEqualTo(Duration.ofHours(6));
    }

    private void makeDue(String dedupeKey) {
        InboundWebhookEvent event = repository.findByDedupeKey(dedupeKey).orElseThrow();
        event.setNextAttemptAt(Instant.now().minusSeconds(1));
        repository.save(event);
    }

    static class ControllableHandler implements InboundWebhookHandler {
        final AtomicInteger calls = new AtomicInteger();
        volatile Consumer<InboundWebhookEvent> behaviour = event -> { };

        @Override
        public String provider() {
            return PROVIDER;
        }

        @Override
        public void handle(InboundWebhookEvent event) {
            calls.incrementAndGet();
            behaviour.accept(event);
        }
    }

    @TestConfiguration(proxyBeanMethods = false)
    static class TestHandlerConfig {
        @Bean
        ControllableHandler controllableTestHandler() {
            return new ControllableHandler();
        }
    }
}
