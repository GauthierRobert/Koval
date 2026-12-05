package com.koval.trainingplannerbackend.integration.strava;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.integration.strava.StravaUploadService.Status;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import com.koval.trainingplannerbackend.training.history.fit.FitFileStore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.client.HttpClientErrorException;

import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class StravaUploadServiceTest {

    @Mock
    private StravaApiClient stravaApiClient;
    @Mock
    private CompletedSessionRepository sessionRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private FitFileStore fitFileStore;

    private StravaUploadService service;
    private User user;
    private CompletedSession session;
    private final byte[] fit = {1, 2, 3};

    @BeforeEach
    void setUp() {
        service = new StravaUploadService(stravaApiClient, sessionRepository, userRepository, fitFileStore);
        user = new User();
        user.setId("u1");
        user.setStravaRefreshToken("refresh");
        session = new CompletedSession();
        session.setId("s1");
        session.setUserId("u1");
        session.setTitle("Sweet spot 3x12");
    }

    private void connectedWithFit() {
        when(sessionRepository.findByIdAndUserId("s1", "u1")).thenReturn(Optional.of(session));
        when(userRepository.findById("u1")).thenReturn(Optional.of(user));
        when(fitFileStore.read(session)).thenReturn(Optional.of(fit));
    }

    @Test
    void upload_processedRide_linksTheStravaActivity() {
        connectedWithFit();
        when(stravaApiClient.uploadFit(eq(user), eq(fit), eq("Sweet spot 3x12"), anyString(),
                eq("koval-s1.fit"), eq(true)))
                .thenReturn(Map.of("id", 9L, "activity_id", 1234L));
        when(sessionRepository.findById("s1")).thenReturn(Optional.of(session));

        StravaUploadService.UploadResult result = service.upload("s1", "u1");

        assertEquals(Status.UPLOADED, result.status());
        assertEquals("1234", result.stravaActivityId());
        assertEquals("1234", session.getStravaActivityId());
        verify(sessionRepository).save(session);
    }

    @Test
    void upload_rideAlreadyOnStrava_doesNotUploadAgain() {
        session.setStravaActivityId("77");
        when(sessionRepository.findByIdAndUserId("s1", "u1")).thenReturn(Optional.of(session));

        assertEquals(Status.ALREADY_ON_STRAVA, service.upload("s1", "u1").status());
        verify(stravaApiClient, never()).uploadFit(any(), any(), any(), any(), any(), anyBoolean());
    }

    @Test
    void upload_stravaNotLinked_reportsNotConnected() {
        user.setStravaRefreshToken(null);
        when(sessionRepository.findByIdAndUserId("s1", "u1")).thenReturn(Optional.of(session));
        when(userRepository.findById("u1")).thenReturn(Optional.of(user));

        assertEquals(Status.NOT_CONNECTED, service.upload("s1", "u1").status());
    }

    @Test
    void upload_withoutFit_reportsNoFit() {
        when(sessionRepository.findByIdAndUserId("s1", "u1")).thenReturn(Optional.of(session));
        when(userRepository.findById("u1")).thenReturn(Optional.of(user));
        when(fitFileStore.read(session)).thenReturn(Optional.empty());

        assertEquals(Status.NO_FIT, service.upload("s1", "u1").status());
    }

    @Test
    void upload_missingWritePermission_asksToReconnect() {
        connectedWithFit();
        when(stravaApiClient.uploadFit(any(), any(), any(), any(), any(), anyBoolean()))
                .thenThrow(HttpClientErrorException.create(HttpStatus.UNAUTHORIZED, "Authorization Error",
                        null, null, null));

        assertEquals(Status.RECONNECT_REQUIRED, service.upload("s1", "u1").status());
    }

    @Test
    void upload_duplicateOnStrava_linksTheExistingActivity() {
        connectedWithFit();
        when(stravaApiClient.uploadFit(any(), any(), any(), any(), any(), anyBoolean()))
                .thenReturn(Map.of("id", 9L, "error",
                        "koval-s1.fit duplicate of <a href='/activities/5555'>5555</a>"));
        when(sessionRepository.findById("s1")).thenReturn(Optional.of(session));

        StravaUploadService.UploadResult result = service.upload("s1", "u1");

        assertEquals(Status.ALREADY_ON_STRAVA, result.status());
        assertEquals("5555", session.getStravaActivityId());
    }

    @Test
    void claimUploadedActivity_linksKovalUploadsAndIgnoresOthers() {
        when(sessionRepository.findByIdAndUserId("s1", "u1")).thenReturn(Optional.of(session));
        when(sessionRepository.findById("s1")).thenReturn(Optional.of(session));

        assertTrue(service.claimUploadedActivity("u1", Map.of("id", 42L, "external_id", "koval-s1.fit")));
        assertEquals("42", session.getStravaActivityId());

        assertFalse(service.claimUploadedActivity("u1", Map.of("id", 43L, "external_id", "garmin_push_1")));
        assertFalse(service.claimUploadedActivity("u1", Map.of("id", 44L)));
    }
}
