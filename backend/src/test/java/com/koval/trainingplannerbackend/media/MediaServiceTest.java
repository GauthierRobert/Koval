package com.koval.trainingplannerbackend.media;

import com.koval.trainingplannerbackend.club.membership.ClubAuthorizationService;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.media.dto.RequestUploadUrlRequest;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class MediaServiceTest {

    @Test
    void uploadUrlForAClub_requiresActiveMembership() {
        MediaRepository repo = mock(MediaRepository.class);
        MediaStorageService storage = mock(MediaStorageService.class);
        when(storage.getProperties()).thenReturn(new MediaStorageProperties());
        ClubAuthorizationService auth = mock(ClubAuthorizationService.class);
        doThrow(new ForbiddenOperationException("no")).when(auth).requireActiveMember("u", "club1");
        MediaService service = new MediaService(repo, storage, mock(MediaProcessingService.class), auth);

        RequestUploadUrlRequest req = new RequestUploadUrlRequest(
                MediaPurpose.values()[0], "image/png", 1024, "club1", "a.png");

        assertThrows(ForbiddenOperationException.class, () -> service.requestUploadUrl("u", req));
        verify(storage, never()).signedUploadUrl(anyString(), anyString(), anyLong());
        verify(repo, never()).save(any());
    }

    private static Media media(String id, String owner, boolean confirmed, MediaPurpose purpose) {
        Media m = new Media();
        m.setId(id);
        m.setOwnerId(owner);
        m.setConfirmed(confirmed);
        m.setPurpose(purpose);
        return m;
    }

    private static MediaService serviceWith(MediaRepository repo) {
        return new MediaService(repo, mock(MediaStorageService.class), mock(MediaProcessingService.class),
                mock(ClubAuthorizationService.class));
    }

    @Test
    void requireOwnedAndConfirmed_loadsAllIdsInOneQueryAndAcceptsDuplicates() {
        MediaRepository repo = mock(MediaRepository.class);
        MediaPurpose purpose = MediaPurpose.values()[0];
        when(repo.findAllById(List.of("a", "b"))).thenReturn(List.of(
                media("b", "u", true, purpose), media("a", "u", true, purpose)));

        serviceWith(repo).requireOwnedAndConfirmed("u", List.of("a", "b", "a"), purpose);

        verify(repo).findAllById(List.of("a", "b"));
        verify(repo, never()).findById(anyString());
    }

    @Test
    void requireOwnedAndConfirmed_reportsTheFirstFailingIdInInputOrder() {
        MediaRepository repo = mock(MediaRepository.class);
        MediaPurpose purpose = MediaPurpose.values()[0];
        when(repo.findAllById(List.of("a", "b", "c"))).thenReturn(List.of(
                media("a", "u", true, purpose), media("b", "u", false, purpose)));

        IllegalStateException e = assertThrows(IllegalStateException.class,
                () -> serviceWith(repo).requireOwnedAndConfirmed("u", List.of("a", "b", "c"), purpose));
        assertEquals("Media b not confirmed", e.getMessage());
    }

    @Test
    void requireOwnedAndConfirmed_givenMissingId_throwsNotFound() {
        MediaRepository repo = mock(MediaRepository.class);
        MediaPurpose purpose = MediaPurpose.values()[0];
        when(repo.findAllById(List.of("x", "a"))).thenReturn(List.of(media("a", "other", true, purpose)));

        ResourceNotFoundException e = assertThrows(ResourceNotFoundException.class,
                () -> serviceWith(repo).requireOwnedAndConfirmed("u", List.of("x", "a"), purpose));
        assertEquals("Media not found: x", e.getMessage());
    }

    @Test
    void requireOwnedAndConfirmed_givenForeignMedia_throwsNotOwned() {
        MediaRepository repo = mock(MediaRepository.class);
        MediaPurpose purpose = MediaPurpose.values()[0];
        when(repo.findAllById(List.of("a"))).thenReturn(List.of(media("a", "other", true, purpose)));

        ForbiddenOperationException e = assertThrows(ForbiddenOperationException.class,
                () -> serviceWith(repo).requireOwnedAndConfirmed("u", List.of("a"), purpose));
        assertEquals("Media a not owned by user", e.getMessage());
    }

    @Test
    void requireOwnedAndConfirmed_givenNoIds_queriesNothing() {
        MediaRepository repo = mock(MediaRepository.class);

        serviceWith(repo).requireOwnedAndConfirmed("u", List.of(), MediaPurpose.values()[0]);

        verifyNoInteractions(repo);
    }
}
