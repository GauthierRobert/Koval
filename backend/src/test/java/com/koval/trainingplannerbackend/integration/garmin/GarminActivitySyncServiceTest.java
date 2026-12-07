package com.koval.trainingplannerbackend.integration.garmin;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.integration.activity.ActivityImporter;
import com.koval.trainingplannerbackend.integration.activity.CrossProviderDeduplicationService;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import com.koval.trainingplannerbackend.training.history.SessionFitFileService;
import com.koval.trainingplannerbackend.training.history.SessionService;
import com.koval.trainingplannerbackend.training.history.fit.FitFileStore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;

import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class GarminActivitySyncServiceTest {

    private static final String CALLBACK = "https://apis.garmin.com/wellness-api/rest/activityFile?id=9";
    private static final byte[] FIT = {1, 2, 3};

    private GarminOAuthService oauthService;
    private GarminApiClient apiClient;
    private CompletedSessionRepository sessionRepository;
    private SessionService sessionService;
    private SessionFitFileService fitFileService;
    private FitFileStore fitFileStore;
    private GarminActivitySyncService service;
    private User user;

    @BeforeEach
    void setUp() {
        oauthService = mock(GarminOAuthService.class);
        apiClient = mock(GarminApiClient.class);
        sessionRepository = mock(CompletedSessionRepository.class);
        sessionService = mock(SessionService.class);
        fitFileService = mock(SessionFitFileService.class);
        fitFileStore = mock(FitFileStore.class);
        ActivityImporter importer = new ActivityImporter(new CrossProviderDeduplicationService(sessionRepository),
                sessionService, fitFileStore, fitFileService);
        service = new GarminActivitySyncService(oauthService, apiClient, sessionRepository, importer,
                fitFileService, fitFileStore, mock(UserRepository.class));
        user = new User();
        user.setId("u1");
        when(oauthService.ensureValidToken(user)).thenReturn("at");
    }

    @Test
    void summary_createsSessionWithGarminId() {
        when(sessionRepository.existsByGarminActivityId("11")).thenReturn(false);

        service.importActivitySummary(user, Map.of("activityId", 11, "activityType", "ROAD_BIKING",
                "startTimeInSeconds", 1_700_000_000, "durationInSeconds", 3600, "distanceInMeters", 30000.0));

        verify(sessionService).saveSession(
                org.mockito.ArgumentMatchers.argThat(s -> "11".equals(s.getGarminActivityId())
                        && "CYCLING".equals(s.getSportType())
                        && s.getTotalDistance() == 30000.0),
                eq("u1"), eq(true));
    }

    @Test
    void summary_alreadyImported_isSkipped() {
        when(sessionRepository.existsByGarminActivityId("11")).thenReturn(true);

        service.importActivitySummary(user, Map.of("activityId", 11));

        verify(sessionService, never()).saveSession(any(), anyString(), anyBoolean());
    }

    @Test
    void file_attachesFitToExistingSession() {
        CompletedSession existing = new CompletedSession();
        existing.setUserId("u1");
        existing.setGarminActivityId("11");
        when(apiClient.downloadActivityFile("at", CALLBACK)).thenReturn(Optional.of(FIT));
        when(sessionRepository.findByGarminActivityId("11")).thenReturn(Optional.of(existing));

        service.importActivityFile(user, Map.of("activityId", 11, "fileType", "FIT", "callbackURL", CALLBACK));

        verify(fitFileStore).store(existing, FIT);
        verify(fitFileService).recomputeMetricsAfterFitChange(existing, FIT);
        verify(sessionService, never()).saveSession(any(), anyString(), anyBoolean());
    }

    @Test
    void file_beforeSummary_createsSession() {
        CompletedSession created = new CompletedSession();
        when(apiClient.downloadActivityFile("at", CALLBACK)).thenReturn(Optional.of(FIT));
        when(sessionRepository.findByGarminActivityId("11")).thenReturn(Optional.empty());
        when(sessionService.saveSession(any(), eq("u1"), eq(true))).thenReturn(created);

        service.importActivityFile(user, Map.of("activityId", 11, "fileType", "FIT", "callbackURL", CALLBACK));

        verify(fitFileStore).store(created, FIT);
    }

    @Test
    void file_racingWithSummary_attachesToTheWinner() {
        CompletedSession winner = new CompletedSession();
        winner.setUserId("u1");
        when(apiClient.downloadActivityFile("at", CALLBACK)).thenReturn(Optional.of(FIT));
        when(sessionRepository.findByGarminActivityId("11"))
                .thenReturn(Optional.empty(), Optional.empty(), Optional.of(winner));
        when(sessionService.saveSession(any(), eq("u1"), eq(true))).thenThrow(new DuplicateKeyException("dup"));

        service.importActivityFile(user, Map.of("activityId", 11, "fileType", "FIT", "callbackURL", CALLBACK));

        verify(fitFileStore).store(winner, FIT);
    }

    @Test
    void file_ofAnotherUsersActivity_isNotAttached() {
        CompletedSession foreign = new CompletedSession();
        foreign.setUserId("someone-else");
        when(apiClient.downloadActivityFile("at", CALLBACK)).thenReturn(Optional.of(FIT));
        when(sessionRepository.findByGarminActivityId("11")).thenReturn(Optional.of(foreign));

        service.importActivityFile(user, Map.of("activityId", 11, "fileType", "FIT", "callbackURL", CALLBACK));

        verify(fitFileStore, never()).store(any(), any());
        verify(apiClient, never()).downloadActivityFile(anyString(), anyString());
    }

    @Test
    void file_forSessionThatAlreadyHasFit_isNotDownloaded() {
        CompletedSession existing = new CompletedSession();
        existing.setUserId("u1");
        existing.setFitFileId("abc");
        when(sessionRepository.findByGarminActivityId("11")).thenReturn(Optional.of(existing));

        service.importActivityFile(user, Map.of("activityId", 11, "fileType", "FIT", "callbackURL", CALLBACK));

        verify(apiClient, never()).downloadActivityFile(anyString(), anyString());
        verify(fitFileStore, never()).store(any(), any());
    }

    @Test
    void nonFitFile_isIgnored() {
        service.importActivityFile(user, Map.of("activityId", 11, "fileType", "GPX", "callbackURL", CALLBACK));

        verify(apiClient, never()).downloadActivityFile(anyString(), anyString());
    }

    @Test
    void activityFileUrl_mustBeGarminHttps() {
        assertThat(GarminApiClient.isGarminActivityFileUrl(CALLBACK)).isTrue();
        assertThat(GarminApiClient.isGarminActivityFileUrl("http://apis.garmin.com/wellness-api/rest/activityFile")).isFalse();
        assertThat(GarminApiClient.isGarminActivityFileUrl("https://evil.example/wellness-api/rest/activityFile")).isFalse();
        assertThat(GarminApiClient.isGarminActivityFileUrl("https://apis.garmin.com.evil.example/wellness-api/rest/activityFile")).isFalse();
        assertThat(GarminApiClient.isGarminActivityFileUrl("https://x@apis.garmin.com/wellness-api/rest/activityFile")).isFalse();
        assertThat(GarminApiClient.isGarminActivityFileUrl("https://apis.garmin.com/other")).isFalse();
        assertThat(GarminApiClient.isGarminActivityFileUrl(null)).isFalse();
    }
}
