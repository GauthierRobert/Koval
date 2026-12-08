package com.koval.trainingplannerbackend.integration.wahoo;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.integration.activity.ActivityImporter;
import com.koval.trainingplannerbackend.integration.activity.ActivityProvider;
import com.koval.trainingplannerbackend.integration.activity.CrossProviderDeduplicationService;
import com.koval.trainingplannerbackend.integration.activity.ImportedActivityLookup;
import com.koval.trainingplannerbackend.integration.activity.SyncResult;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import com.koval.trainingplannerbackend.training.history.SessionFitFileService;
import com.koval.trainingplannerbackend.training.history.SessionService;
import com.koval.trainingplannerbackend.training.history.fit.FitFileStore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class WahooActivitySyncServiceTest {

    private static final String FIT_URL = "https://cdn.wahooligan.com/wahoo-cloud/production/uploads/workout_file/file/x/2.fit";

    private WahooOAuthService oauthService;
    private WahooApiClient apiClient;
    private CompletedSessionRepository sessionRepository;
    private SessionService sessionService;
    private FitFileStore fitFileStore;
    private UserRepository userRepository;
    private ImportedActivityLookup importedActivityLookup;
    private WahooActivitySyncService service;
    private User user;

    @BeforeEach
    @SuppressWarnings("unchecked")
    void setUp() {
        oauthService = mock(WahooOAuthService.class);
        apiClient = mock(WahooApiClient.class);
        sessionRepository = mock(CompletedSessionRepository.class);
        sessionService = mock(SessionService.class);
        fitFileStore = mock(FitFileStore.class);
        userRepository = mock(UserRepository.class);
        importedActivityLookup = mock(ImportedActivityLookup.class);
        ActivityImporter importer = new ActivityImporter(new CrossProviderDeduplicationService(sessionRepository),
                sessionService, fitFileStore, mock(SessionFitFileService.class));
        service = new WahooActivitySyncService(oauthService, apiClient, sessionRepository, sessionService,
                importer, userRepository, importedActivityLookup);
        user = new User();
        user.setId("u1");
        user.setWahooUserId("60462");
        user.setWahooAccessToken("at");
        when(oauthService.ensureValidToken(user)).thenReturn("at");
        when(userRepository.findById("u1")).thenReturn(Optional.of(user));
        when(sessionService.importInBulk(eq("u1"), any())).thenAnswer(inv -> ((Supplier<?>) inv.getArgument(1)).get());
        when(sessionService.saveSession(any(), eq("u1"), anyBoolean())).thenAnswer(inv -> inv.getArgument(0));
    }

    @Test
    void history_importsDoneWorkoutsSkipsKnownPlannedAndOldOnes() {
        Instant now = Instant.now();
        when(apiClient.listWorkouts("at", 1)).thenReturn(new WahooApiClient.WorkoutPage(List.of(
                workout(5, now.plus(2, ChronoUnit.DAYS), 0),     // planned, in the future
                workout(4, now.minus(1, ChronoUnit.DAYS), 0),    // done, summary fetched
                workout(3, now.minus(2, ChronoUnit.DAYS), 1),    // already imported
                workout(2, now.minus(3, ChronoUnit.DAYS), 0),    // listed but never done
                workout(1, now.minus(40, ChronoUnit.DAYS), 0)),  // outside the window
                5));
        when(importedActivityLookup.find("u1", ActivityProvider.WAHOO, List.of("4", "3", "2")))
                .thenReturn(new ImportedActivityLookup.ImportedIds(Set.of("3"), Set.of()));
        when(apiClient.getWorkout("at", "4")).thenReturn(Map.of("id", 4, "workout_summary", Map.of(
                "duration_total_accum", "3600.0", "duration_active_accum", "3500.0",
                "distance_accum", "40000.00", "power_avg", "210.5", "file", Map.of("url", FIT_URL))));
        when(apiClient.getWorkout("at", "2")).thenReturn(Map.of("id", 2));
        when(apiClient.downloadFit(FIT_URL)).thenReturn(Optional.of(new byte[]{1}));

        SyncResult result = service.importHistory("u1");

        assertThat(result).isEqualTo(new SyncResult(2, 1, 1, 0));
        verify(sessionService).saveSession(argThat(s -> "4".equals(s.getWahooActivityId())
                && "CYCLING".equals(s.getSportType()) && s.getTotalDurationSeconds() == 3600
                && s.getMovingTimeSeconds() == 3500 && s.getAvgPower() == 210.5), eq("u1"), eq(false));
        verify(fitFileStore).store(any(), any());
        assertThat(user.getWahooLastSyncAt()).isNotNull();
    }

    @Test
    void push_importsTheNestedWorkout() {
        Map<String, Object> summary = Map.of("id", 8297, "heart_rate_avg", "142.0", "file", Map.of("url", FIT_URL),
                "workout", Map.of("id", 147564959, "workout_type_id", 1, "name", "Easy run",
                        "starts", "2026-12-01T07:30:00.000Z"));

        service.importPushedSummary(user, summary);

        verify(sessionService).saveSession(argThat((CompletedSession s) -> "147564959".equals(s.getWahooActivityId())
                && "RUNNING".equals(s.getSportType()) && "Easy run".equals(s.getTitle())
                && s.getAvgHR() == 142.0), eq("u1"), eq(true));
    }

    @Test
    void push_alreadyImported_isSkipped() {
        when(sessionRepository.existsByWahooActivityId("7")).thenReturn(true);

        service.importPushedSummary(user, Map.of("workout", Map.of("id", 7)));

        verify(sessionService, never()).saveSession(any(), anyString(), anyBoolean());
    }

    @Test
    void mapper_mapsWorkoutTypes() {
        assertThat(WahooActivityMapper.sportType(0)).isEqualTo("CYCLING");
        assertThat(WahooActivityMapper.sportType(61)).isEqualTo("CYCLING");
        assertThat(WahooActivityMapper.sportType("5")).isEqualTo("RUNNING");
        assertThat(WahooActivityMapper.sportType(26)).isEqualTo("SWIMMING");
        assertThat(WahooActivityMapper.sportType(17)).isEqualTo("OTHER");
        assertThat(WahooActivityMapper.sportType(null)).isEqualTo("OTHER");
    }

    @Test
    void fitUrl_mustBeHttpsOnWahooDomain() {
        WahooApiClient client = new WahooApiClient("https://api.wahooligan.com", "wahooligan.com");
        assertThat(client.isWahooFileUrl(FIT_URL)).isTrue();
        assertThat(client.isWahooFileUrl("http://cdn.wahooligan.com/a.fit")).isFalse();
        assertThat(client.isWahooFileUrl("https://evilwahooligan.com/a.fit")).isFalse();
        assertThat(client.isWahooFileUrl("https://wahooligan.com.evil.example/a.fit")).isFalse();
        assertThat(client.isWahooFileUrl("https://x@cdn.wahooligan.com/a.fit")).isFalse();
    }

    private static Map<String, Object> workout(int id, Instant starts, int typeId) {
        return Map.of("id", id, "starts", starts.toString(), "workout_type_id", typeId, "minutes", 60);
    }
}
