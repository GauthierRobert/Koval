package com.koval.trainingplannerbackend.integration.sync;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.training.model.CyclingTraining;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class WorkoutSyncExecutorTest {

    private final WorkoutSyncRecordRepository records = mock(WorkoutSyncRecordRepository.class);
    private final WorkoutSyncProvider provider = mock(WorkoutSyncProvider.class);
    private final WorkoutSyncExecutor executor = new WorkoutSyncExecutor(records);
    private final User athlete = new User();
    private final WorkoutSyncPayload payload = new WorkoutSyncPayload("a1", WorkoutSyncSourceType.SCHEDULED_WORKOUT,
            "sw1", new CyclingTraining(), LocalDate.now().plusDays(2), "Threshold", null);

    @BeforeEach
    void setUp() {
        athlete.setId("a1");
        when(provider.providerId()).thenReturn("p");
        when(provider.handles(any())).thenReturn(true);
        when(records.save(any())).thenAnswer(i -> i.getArgument(0));
        when(records.findByAthleteIdAndSourceTypeAndSourceIdAndProviderId("a1",
                WorkoutSyncSourceType.SCHEDULED_WORKOUT, "sw1", "p")).thenReturn(Optional.empty());
    }

    private WorkoutSyncRecord existing(String ref, WorkoutSyncStatus status) {
        WorkoutSyncRecord record = new WorkoutSyncRecord("a1", WorkoutSyncSourceType.SCHEDULED_WORKOUT, "sw1", "p");
        record.setExternalRef(ref);
        record.setStatus(status);
        when(records.findByAthleteIdAndSourceTypeAndSourceIdAndProviderId("a1",
                WorkoutSyncSourceType.SCHEDULED_WORKOUT, "sw1", "p")).thenReturn(Optional.of(record));
        return record;
    }

    @Test
    void firstSync_createsAndStoresTheProviderId() {
        when(provider.push(athlete, payload)).thenReturn(Optional.of("ext-1"));

        WorkoutSyncRecord record = executor.upsert(provider, athlete, payload);

        assertEquals(WorkoutSyncStatus.SYNCED, record.getStatus());
        assertEquals("ext-1", record.getExternalRef());
    }

    @Test
    void alreadyPushed_isUpdatedEvenOnACreatedEvent() {
        existing("ext-1", WorkoutSyncStatus.SYNCED);
        when(provider.update(athlete, payload, "ext-1")).thenReturn(Optional.of("ext-1"));

        executor.upsert(provider, athlete, payload);

        verify(provider, never()).push(any(), any());
    }

    @Test
    void deletedCopy_isCreatedAgain() {
        existing("ext-old", WorkoutSyncStatus.DELETED);
        when(provider.push(athlete, payload)).thenReturn(Optional.of("ext-2"));

        assertEquals("ext-2", executor.upsert(provider, athlete, payload).getExternalRef());
    }

    @Test
    void failure_keepsTheMessageAndSchedulesARetry() {
        when(provider.push(athlete, payload)).thenThrow(new IllegalStateException("Nolio API 403 missing_scope"));

        WorkoutSyncRecord record = executor.upsert(provider, athlete, payload);

        assertEquals(WorkoutSyncStatus.FAILED, record.getStatus());
        assertEquals("Nolio API 403 missing_scope", record.getError());
        assertEquals(1, record.getAttempts());
        assertNotNull(record.getNextRetryAt());
        assertTrue(record.getNextRetryAt().isAfter(LocalDateTime.now().plusMinutes(4)));
    }

    @Test
    void lastAttempt_stopsRetrying() {
        WorkoutSyncRecord record = existing(null, WorkoutSyncStatus.FAILED);
        record.setAttempts(WorkoutSyncExecutor.MAX_ATTEMPTS - 1);
        when(provider.push(athlete, payload)).thenThrow(new IllegalStateException("down"));

        assertNull(executor.upsert(provider, athlete, payload).getNextRetryAt());
    }

    @Test
    void pastWorkout_isNotRetried() {
        WorkoutSyncPayload past = new WorkoutSyncPayload("a1", WorkoutSyncSourceType.SCHEDULED_WORKOUT, "sw1",
                new CyclingTraining(), LocalDate.now().minusDays(1), "Old", null);
        when(provider.push(athlete, past)).thenThrow(new IllegalStateException("down"));

        assertNull(executor.upsert(provider, athlete, past).getNextRetryAt());
    }

    @Test
    void success_resetsTheFailureState() {
        WorkoutSyncRecord record = existing(null, WorkoutSyncStatus.FAILED);
        record.setAttempts(3);
        record.setError("down");
        record.setNextRetryAt(LocalDateTime.now());
        when(provider.push(athlete, payload)).thenReturn(Optional.of("ext-1"));

        executor.upsert(provider, athlete, payload);

        assertEquals(0, record.getAttempts());
        assertNull(record.getError());
        assertNull(record.getNextRetryAt());
    }

    @Test
    void workoutTheProviderSkips_isNeitherPushedNorRecorded() {
        when(provider.handles(payload)).thenReturn(false);

        assertNull(executor.upsert(provider, athlete, payload));
        verify(provider, never()).push(any(), any());
        verify(records, never()).save(any());
    }

    @Test
    void failedDelete_isKeptForRetry() {
        WorkoutSyncRecord record = existing("ext-1", WorkoutSyncStatus.SYNCED);
        doThrow(new IllegalStateException("timeout")).when(provider).delete(any(), any(), anyString());

        executor.delete(provider, athlete, record);

        assertEquals(WorkoutSyncStatus.DELETE_FAILED, record.getStatus());
        assertEquals("ext-1", record.getExternalRef());
        assertNotNull(record.getNextRetryAt());
    }

    @Test
    void delete_clearsTheProviderId() {
        WorkoutSyncRecord record = existing("ext-1", WorkoutSyncStatus.SYNCED);

        executor.delete(provider, athlete, record);

        assertEquals(WorkoutSyncStatus.DELETED, record.getStatus());
        assertNull(record.getExternalRef());
    }

    @Test
    void neverPushed_deleteOnlyDropsTheRecord() {
        WorkoutSyncRecord record = existing(null, WorkoutSyncStatus.FAILED);

        executor.delete(provider, athlete, record);

        verify(records).delete(record);
        verify(provider, never()).delete(any(), any(), any());
    }

    @Test
    void retryDelay_doubles() {
        assertEquals(Duration.ofMinutes(5), WorkoutSyncExecutor.retryDelay(1));
        assertEquals(Duration.ofMinutes(10), WorkoutSyncExecutor.retryDelay(2));
        assertEquals(Duration.ofMinutes(80), WorkoutSyncExecutor.retryDelay(5));
    }

    @Test
    void unchangedCopy_isNotSentAgain() {
        WorkoutSyncRecord record = existing("ext-1", WorkoutSyncStatus.SYNCED);
        record.setContentHash("h1");
        when(provider.fingerprint(payload)).thenReturn("h1");

        executor.upsert(provider, athlete, payload);

        verify(provider, never()).update(any(), any(), any());
        verify(provider, never()).push(any(), any());
    }

    @Test
    void changedCopy_isUpdatedAndTheNewFingerprintKept() {
        WorkoutSyncRecord record = existing("ext-1", WorkoutSyncStatus.SYNCED);
        record.setContentHash("h1");
        when(provider.fingerprint(payload)).thenReturn("h2");
        when(provider.update(athlete, payload, "ext-1")).thenReturn(Optional.of("ext-1"));

        executor.upsert(provider, athlete, payload);

        verify(provider).update(athlete, payload, "ext-1");
        assertEquals("h2", record.getContentHash());
    }

    @Test
    void forcedSend_updatesEvenAnUnchangedCopy() {
        WorkoutSyncRecord record = existing("ext-1", WorkoutSyncStatus.SYNCED);
        record.setContentHash("h1");
        when(provider.fingerprint(payload)).thenReturn("h1");
        when(provider.update(athlete, payload, "ext-1")).thenReturn(Optional.of("ext-1"));

        executor.upsert(provider, athlete, payload, true);

        verify(provider).update(athlete, payload, "ext-1");
    }
}
