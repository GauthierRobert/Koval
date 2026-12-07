package com.koval.trainingplannerbackend.integration.webhook;

import com.mongodb.MongoBulkWriteException;
import com.mongodb.ServerAddress;
import com.mongodb.bulk.BulkWriteError;
import com.mongodb.bulk.BulkWriteResult;
import org.bson.BsonDocument;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.mongodb.BulkOperationException;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.scheduling.TaskScheduler;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * {@link InboundWebhookStore#acceptAll} must end in the same state (stored events, processed
 * events, exception) as calling {@link InboundWebhookStore#accept} for each event in order.
 * Mongo is simulated in memory with a unique dedupe key and an ordered insertMany.
 */
class InboundWebhookStoreAcceptAllTest {

    private static final String FAILING_PAYLOAD = "{\"fail\":true}";

    /** dedupeKey -> stored event id, in insertion order. */
    private final Map<String, String> stored = new LinkedHashMap<>();
    private final List<String> processed = new ArrayList<>();
    private InboundWebhookStore store;

    @BeforeEach
    void setUp() {
        InboundWebhookRepository repository = mock(InboundWebhookRepository.class);
        InboundWebhookProcessor processor = mock(InboundWebhookProcessor.class);
        MongoTemplate mongoTemplate = mock(MongoTemplate.class);

        when(repository.insert(any(InboundWebhookEvent.class))).thenAnswer(inv -> {
            InboundWebhookEvent event = inv.getArgument(0);
            if (FAILING_PAYLOAD.equals(event.getPayload())) throw new DataIntegrityViolationException("boom");
            if (stored.containsKey(event.getDedupeKey())) throw new DuplicateKeyException("dup");
            event.setId("single-" + stored.size());
            stored.put(event.getDedupeKey(), event.getId());
            return event;
        });
        when(mongoTemplate.insert(anyList(), eq(InboundWebhookEvent.class))).thenAnswer(inv -> {
            List<InboundWebhookEvent> events = inv.getArgument(0);
            for (int i = 0; i < events.size(); i++) {
                InboundWebhookEvent event = events.get(i);
                if (FAILING_PAYLOAD.equals(event.getPayload())) {
                    throw new BulkOperationException("boom", bulkError(i, 2));
                }
                if (stored.containsKey(event.getDedupeKey())) {
                    throw new DuplicateKeyException("dup", bulkError(i, 11000));
                }
                stored.put(event.getDedupeKey(), event.getId());
            }
            return events;
        });
        doAnswer(inv -> processed.add(inv.getArgument(0))).when(processor).processAsync(any());

        store = new InboundWebhookStore(repository, processor, mock(TaskScheduler.class), mongoTemplate);
    }

    private static MongoBulkWriteException bulkError(int index, int code) {
        return new MongoBulkWriteException(BulkWriteResult.acknowledged(index, 0, 0, 0, List.of(), List.of()),
                List.of(new BulkWriteError(code, "error", new BsonDocument(), index)), null,
                new ServerAddress(), Set.of());
    }

    private static InboundWebhookStore.Event event(String key) {
        return new InboundWebhookStore.Event("garmin", "activities", key, "{\"k\":\"" + key + "\"}");
    }

    @Test
    void storesAndProcessesEveryNewEvent() {
        store.acceptAll(List.of(event("a"), event("b"), event("c")));

        assertThat(stored.keySet()).containsExactly("garmin:a", "garmin:b", "garmin:c");
        assertThat(processed).containsExactlyElementsOf(stored.values());
    }

    @Test
    void duplicatesAreSkippedAndTheRestIsStillStored() {
        store.accept(event("known"));
        processed.clear();

        store.acceptAll(List.of(event("a"), event("known"), event("b"), event("a"), event("c")));

        assertThat(stored.keySet()).containsExactly("garmin:known", "garmin:a", "garmin:b", "garmin:c");
        assertThat(processed).containsExactly(stored.get("garmin:a"), stored.get("garmin:b"), stored.get("garmin:c"));
    }

    @Test
    void otherFailure_keepsEarlierEventsProcessedAndStopsLikeThePerEventLoop() {
        InboundWebhookStore.Event failing = new InboundWebhookStore.Event("garmin", "activities", "x", FAILING_PAYLOAD);

        assertThatThrownBy(() -> store.acceptAll(List.of(event("a"), failing, event("c"))))
                .isInstanceOf(DataAccessException.class)
                .hasMessage("boom");

        assertThat(stored.keySet()).containsExactly("garmin:a");
        assertThat(processed).containsExactly(stored.get("garmin:a"));
    }

    @Test
    void emptyList_doesNothing() {
        store.acceptAll(List.of());

        assertThat(stored).isEmpty();
        assertThat(processed).isEmpty();
    }
}
