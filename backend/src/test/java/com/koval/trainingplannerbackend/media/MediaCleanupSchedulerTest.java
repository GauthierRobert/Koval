package com.koval.trainingplannerbackend.media;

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
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class MediaCleanupSchedulerTest {

    @Mock private MediaRepository mediaRepository;
    @Mock private MediaStorageService storage;

    private MediaCleanupScheduler scheduler;

    @BeforeEach
    void setUp() {
        scheduler = new MediaCleanupScheduler(mediaRepository, storage);
    }

    private static Media media(String objectName) {
        Media m = new Media();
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
    void purgeUnconfirmedMedia_givenNoStaleMedia_deletesNothing() {
        enabledWithRetention(Duration.ofHours(24));
        when(mediaRepository.findByConfirmedFalseAndCreatedAtBefore(any())).thenReturn(List.of());

        scheduler.purgeUnconfirmedMedia();

        verify(mediaRepository, never()).deleteAll(anyIterable());
        verify(storage, never()).deleteObject(any());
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

        verify(storage).deleteObject("a.png");
        verify(storage).deleteObject("b.png");
        verify(mediaRepository).deleteAll(stale);
    }

    @Test
    void purgeUnconfirmedMedia_givenObjectDeletionThrows_continuesAndDeletesDocuments() {
        enabledWithRetention(Duration.ofHours(24));
        List<Media> stale = List.of(media("a.png"), media("b.png"));
        when(mediaRepository.findByConfirmedFalseAndCreatedAtBefore(any())).thenReturn(stale);
        org.mockito.Mockito.lenient().when(storage.deleteObject("a.png")).thenThrow(new IllegalStateException("GCS not configured"));

        scheduler.purgeUnconfirmedMedia();

        verify(storage).deleteObject("b.png");
        verify(mediaRepository).deleteAll(stale);
    }
}
