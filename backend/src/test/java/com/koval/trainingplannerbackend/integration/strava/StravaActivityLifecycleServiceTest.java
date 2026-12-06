package com.koval.trainingplannerbackend.integration.strava;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import com.koval.trainingplannerbackend.training.history.SessionService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class StravaActivityLifecycleServiceTest {

    private CompletedSessionRepository sessionRepository;
    private SessionService sessionService;
    private StravaActivitySyncService syncService;
    private UserRepository userRepository;
    private StravaApiClient apiClient;
    private StravaActivityLifecycleService service;
    private User user;

    @BeforeEach
    void setUp() {
        sessionRepository = mock(CompletedSessionRepository.class);
        sessionService = mock(SessionService.class);
        syncService = mock(StravaActivitySyncService.class);
        userRepository = mock(UserRepository.class);
        apiClient = mock(StravaApiClient.class);
        service = new StravaActivityLifecycleService(sessionRepository, sessionService, syncService,
                userRepository, apiClient);
        user = new User();
        user.setId("u1");
        user.setStravaId("111");
        user.setStravaAccessToken("at");
        user.setStravaRefreshToken("rt");
    }

    private static CompletedSession stravaImport(String stravaId) {
        CompletedSession session = new CompletedSession();
        session.setId("s1");
        session.setUserId("u1");
        session.setStravaActivityId(stravaId);
        session.setSyntheticCompletion(false); // set by the Strava import
        session.setTitle("Morning Ride");
        session.setSportType("CYCLING");
        return session;
    }

    private static Map<String, Object> stravaActivity(String name, String type) {
        return Map.of("id", 999L, "name", name, "type", type, "athlete", Map.of("id", 111L));
    }

    // ── update ───────────────────────────────────────────────────────────

    @Test
    void update_refreshesTitleAndSportFromStrava() {
        CompletedSession session = stravaImport("999");
        when(sessionRepository.findByUserIdAndStravaActivityId("u1", "999")).thenReturn(Optional.of(session));
        when(apiClient.findActivity(user, "999")).thenReturn(Optional.of(stravaActivity("Hill repeats", "Run")));

        service.applyUpdate(user, "999");

        assertThat(session.getTitle()).isEqualTo("Hill repeats");
        assertThat(session.getSportType()).isEqualTo("RUNNING");
        verify(sessionRepository).save(session);
    }

    @Test
    void update_mergedSession_keepsItsSportButTakesTheTitle() {
        CompletedSession session = stravaImport("999");
        session.setGarminActivityId("g-1");
        when(sessionRepository.findByUserIdAndStravaActivityId("u1", "999")).thenReturn(Optional.of(session));
        when(apiClient.findActivity(user, "999")).thenReturn(Optional.of(stravaActivity("Renamed", "Run")));

        service.applyUpdate(user, "999");

        assertThat(session.getTitle()).isEqualTo("Renamed");
        assertThat(session.getSportType()).isEqualTo("CYCLING");
    }

    @Test
    void update_activityOfAnotherAthlete_isIgnored() {
        CompletedSession session = stravaImport("999");
        when(sessionRepository.findByUserIdAndStravaActivityId("u1", "999")).thenReturn(Optional.of(session));
        when(apiClient.findActivity(user, "999")).thenReturn(Optional.of(
                Map.of("id", 999L, "name", "Hijack", "type", "Run", "athlete", Map.of("id", 222L))));

        service.applyUpdate(user, "999");

        assertThat(session.getTitle()).isEqualTo("Morning Ride");
        verify(sessionRepository, never()).save(any());
    }

    @Test
    void update_activityNotImportedYet_importsIt() {
        when(sessionRepository.findByUserIdAndStravaActivityId("u1", "999")).thenReturn(Optional.empty());

        service.applyUpdate(user, "999");

        verify(syncService).importSingleActivity(user, "999");
    }

    // ── delete ───────────────────────────────────────────────────────────

    @Test
    void delete_stravaOwnedSession_isDeletedThroughTheHistoryFlow() {
        when(sessionRepository.findByUserIdAndStravaActivityId("u1", "999")).thenReturn(Optional.of(stravaImport("999")));
        when(apiClient.findActivity(user, "999")).thenReturn(Optional.empty());

        service.applyDelete(user, "999");

        // deleteSession removes the FIT and puts a linked planned workout back to PENDING.
        verify(sessionService).deleteSession("s1", "u1");
    }

    @Test
    void delete_sessionMergedWithAnotherApp_isOnlyUnlinked() {
        CompletedSession session = stravaImport("999");
        session.setGarminActivityId("g-1");
        when(sessionRepository.findByUserIdAndStravaActivityId("u1", "999")).thenReturn(Optional.of(session));
        when(apiClient.findActivity(user, "999")).thenReturn(Optional.empty());

        service.applyDelete(user, "999");

        assertThat(session.getStravaActivityId()).isNull();
        verify(sessionRepository).save(session);
        verify(sessionService, never()).deleteSession(anyString(), anyString());
    }

    @Test
    void delete_rideRecordedInKovalAndUploadedToStrava_isOnlyUnlinked() {
        CompletedSession session = stravaImport("999");
        session.setSyntheticCompletion(null); // uploaded sessions never carry the import flag
        when(sessionRepository.findByUserIdAndStravaActivityId("u1", "999")).thenReturn(Optional.of(session));
        when(apiClient.findActivity(user, "999")).thenReturn(Optional.empty());

        service.applyDelete(user, "999");

        assertThat(session.getStravaActivityId()).isNull();
        verify(sessionService, never()).deleteSession(anyString(), anyString());
    }

    @Test
    void delete_activityStillOnStrava_isIgnored() {
        when(sessionRepository.findByUserIdAndStravaActivityId("u1", "999")).thenReturn(Optional.of(stravaImport("999")));
        when(apiClient.findActivity(user, "999")).thenReturn(Optional.of(stravaActivity("Still here", "Ride")));

        service.applyDelete(user, "999");

        verify(sessionService, never()).deleteSession(anyString(), anyString());
        verify(sessionRepository, never()).save(any());
    }

    // ── deauthorize ──────────────────────────────────────────────────────

    @Test
    void deauthorize_revokedAccess_clearsTokensButKeepsTheAthleteId() {
        when(userRepository.findByStravaId("111")).thenReturn(Optional.of(user));
        when(apiClient.hasValidAuthorization(user)).thenReturn(false);

        service.deauthorize("111");

        assertThat(user.getStravaAccessToken()).isNull();
        assertThat(user.getStravaRefreshToken()).isNull();
        assertThat(user.getStravaTokenExpiresAt()).isNull();
        assertThat(user.getStravaId()).isEqualTo("111");
        verify(userRepository).save(user);
    }

    @Test
    void deauthorize_accessStillValid_isIgnored() {
        when(userRepository.findByStravaId("111")).thenReturn(Optional.of(user));
        when(apiClient.hasValidAuthorization(user)).thenReturn(true);

        service.deauthorize("111");

        assertThat(user.getStravaRefreshToken()).isEqualTo("rt");
        verify(userRepository, never()).save(any());
    }
}
