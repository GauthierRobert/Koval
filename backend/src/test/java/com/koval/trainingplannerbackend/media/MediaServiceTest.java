package com.koval.trainingplannerbackend.media;

import com.koval.trainingplannerbackend.club.membership.ClubAuthorizationService;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.media.dto.RequestUploadUrlRequest;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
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
}
