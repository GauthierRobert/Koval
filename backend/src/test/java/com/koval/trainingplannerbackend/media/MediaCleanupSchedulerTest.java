package com.koval.trainingplannerbackend.media;

import com.koval.trainingplannerbackend.config.ScheduledJobLock;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyIterable;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class MediaCleanupSchedulerTest {

    @Mock private MediaRepository mediaRepository;
    @Mock private MediaStorageService storage;
    @Mock private ScheduledJobLock jobLock;

    private MediaCleanupScheduler scheduler;

    @BeforeEach
    void setUp() {
        scheduler = new MediaCleanupScheduler(mediaRepository, storage, jobLock);
        lenient().doAnswer(inv -> {
            inv.<Runnable>getArgument(2).run();
            return null;
        }).when(jobLock).runExclusively(eq(MediaCleanupScheduler.JOB_NAME), any(), any());
    }

    private static Media media(String objectName) {
        Media m = new Media();
        m.setId("id-" + objectName);
        m.setObjectName(objectName);
        return m;
    }

    private void enabledWithRetention(Duration retention) {
        MediaStorageProperties props = new MediaStorageProperties();
        props.setUnconfirmedRetention(retention);
        when(storage.isEnabled()).thenReturn(true);
        when(storage.getProperties()).thenReturn(props);
    }

    @Test
    void purgeUnconfirmedMedia_givenStorageDisabled_doesNothing() {
        when(storage.isEnabled()).thenReturn(false);

        scheduler.purgeUnconfirmedMedia();

        verifyNoInteractions(mediaRepository);
    }

    @Test
    void purgeUnconfirmedMedia_givenAnotherInstanceHoldsTheLease_doesNothing() {
        when(storage.isEnabled()).thenReturn(true);
        doNothing().when(jobLock).runExclusively(eq(MediaCleanupScheduler.JOB_NAME), any(), any());

        scheduler.purgeUnconfirmedMedia();

        verifyNoInteractions(mediaRepository);
    }

    @Test
    void purgeUnconfirmedMedia_givenNoStaleMedia_deletesNothing() {
        enabledWithRetention(Duration.ofHours(24));
        when(mediaRepository.findByConfirmedFalseAndCreatedAtBefore(any())).thenReturn(List.of());

        scheduler.purgeUnconfirmedMedia();

        verify(mediaRepository, never()).deleteAllById(anyIterable());
        verify(storage, never()).deleteObject(any());
        verify(storage, never()).deleteObjects(any());
    }

    @Test
    void purgeUnconfirmedMedia_givenRetention_queriesWithCutoffInThePast() {
        enabledWithRetention(Duration.ofHours(6));
        when(mediaRepository.findByConfirmedFalseAndCreatedAtBefore(any())).thenReturn(List.of());
        LocalDateTime before = LocalDateTime.now().minusHours(6);

        scheduler.purgeUnconfirmedMedia();

        ArgumentCaptor<LocalDateTime> cutoff = ArgumentCaptor.forClass(LocalDateTime.class);
        verify(mediaRepository).findByConfirmedFalseAndCreatedAtBefore(cutoff.capture());
        assertThat(cutoff.getValue()).isBetween(before, LocalDateTime.now().minusHours(6));
    }

    @Test
    void purgeUnconfirmedMedia_givenStaleMedia_deletesObjectsThenDocuments() {
        enabledWithRetention(Duration.ofHours(24));
        List<Media> stale = List.of(media("a.png"), media("b.png"));
        when(mediaRepository.findByConfirmedFalseAndCreatedAtBefore(any())).thenReturn(stale);

        scheduler.purgeUnconfirmedMedia();

        verify(storage).deleteObjects(List.of("a.png", "b.png"));
        verify(storage, never()).deleteObject(any());
        verify(mediaRepository).deleteAllById(List.of("id-a.png", "id-b.png"));
    }

    @Test
    void purgeUnconfirmedMedia_givenObjectDeletionThrows_continuesAndDeletesDocuments() {
        enabledWithRetention(Duration.ofHours(24));
        List<Media> stale = List.of(media("a.png"), media("b.png"));
        when(mediaRepository.findByConfirmedFalseAndCreatedAtBefore(any())).thenReturn(stale);
        doThrow(new IllegalStateException("GCS not configured")).when(storage).deleteObjects(any());
        org.mockito.Mockito.lenient().when(storage.deleteObject("a.png")).thenThrow(new IllegalStateException("GCS not configured"));

        scheduler.purgeUnconfirmedMedia();

        verify(storage).deleteObject("a.png");
        verify(storage).deleteObject("b.png");
        verify(mediaRepository).deleteAllById(List.of("id-a.png", "id-b.png"));
    }
}
