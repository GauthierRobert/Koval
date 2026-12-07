package com.koval.trainingplannerbackend.integration.strava;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.integration.activity.ActivityProvider;
import com.koval.trainingplannerbackend.integration.activity.CrossProviderDeduplicationService;
import com.koval.trainingplannerbackend.integration.activity.ImportedActivityLookup;
import com.koval.trainingplannerbackend.integration.activity.SyncResult;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import com.koval.trainingplannerbackend.training.history.SessionFitFileService;
import com.koval.trainingplannerbackend.training.history.SessionService;
import com.koval.trainingplannerbackend.training.history.fit.FitFileStore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class StravaActivitySyncServiceTest {

    @Mock
    private StravaApiClient stravaApiClient;
    @Mock
    private CompletedSessionRepository sessionRepository;
    @Mock
    private SessionService sessionService;
    @Mock
    private SessionFitFileService fitFileService;
    @Mock
    private UserRepository userRepository;
    @Mock
    private FitFileStore fitFileStore;
    @Mock
    private StravaUploadService uploadService;
    @Mock
    private ImportedActivityLookup importedActivityLookup;

    private StravaActivitySyncService service;
    private User user;

    @BeforeEach
    void setUp() {
        service = new StravaActivitySyncService(stravaApiClient, sessionRepository,
                sessionService, fitFileService, userRepository, fitFileStore, uploadService,
                new CrossProviderDeduplicationService(sessionRepository), importedActivityLookup);
        user = new User();
        user.setId("u1");
        user.setStravaRefreshToken("refresh");
        lenient().when(userRepository.findById("u1")).thenReturn(Optional.of(user));
        lenient().when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        lenient().when(importedActivityLookup.find(eq("u1"), eq(ActivityProvider.STRAVA), any()))
                .thenReturn(new ImportedActivityLookup.ImportedIds(Set.of(), Set.of()));
        lenient().when(sessionService.importInBulk(anyString(), any()))
                .thenAnswer(inv -> inv.<java.util.function.Supplier<?>>getArgument(1).get());
        lenient().when(stravaApiClient.fetchActivitiesBetween(any(), anyLong(), anyLong()))
                .thenReturn(List.of());
    }

    private static long epoch(LocalDateTime dateTime) {
        return dateTime.toEpochSecond(ZoneOffset.UTC);
    }

    /** now() drifts a little between test setup and the service call — allow a few seconds. */
    private static void assertEpochClose(long expected, long actual) {
        assertTrue(Math.abs(expected - actual) <= 5,
                "expected epoch ~" + expected + " but was " + actual);
    }

    private void verifyWindow(int days) {
        ArgumentCaptor<Long> after = ArgumentCaptor.forClass(Long.class);
        ArgumentCaptor<Long> before = ArgumentCaptor.forClass(Long.class);
        verify(stravaApiClient).fetchActivitiesBetween(eq(user), after.capture(), before.capture());
        assertEpochClose(epoch(LocalDateTime.now().minusDays(days)), after.getValue());
        assertEpochClose(epoch(LocalDateTime.now()), before.getValue());
    }

    @Test
    void import_windowRunsUpToNow_evenAfterLinkDate() {
        // Activities after the link normally come by webhook; a missed one must still be
        // recoverable, so the window is [now - days, now], not bounded by the link date.
        user.setStravaLinkedAt(LocalDateTime.now().minusDays(14));

        service.importHistory("u1", 90);

        verifyWindow(90);
        assertEpochClose(epoch(LocalDateTime.now().minusDays(90)), epoch(user.getStravaOldestImportedAt()));
    }

    @Test
    void reImport_sameRange_fetchesAgain_andImportsMissedActivity() {
        // Last week was imported before, but the latest activity's webhook was lost.
        user.setStravaLinkedAt(LocalDateTime.now().minusDays(30));
        user.setStravaOldestImportedAt(LocalDateTime.now().minusDays(7));
        when(importedActivityLookup.find("u1", ActivityProvider.STRAVA, List.of("111", "222")))
                .thenReturn(new ImportedActivityLookup.ImportedIds(Set.of("111"), Set.of()));
        when(stravaApiClient.fetchActivitiesBetween(any(), anyLong(), anyLong()))
                .thenReturn(List.of(activity(111L), activity(222L)));
        when(sessionService.saveSession(any(), eq("u1"), eq(false))).thenAnswer(inv -> inv.getArgument(0));

        SyncResult result = service.importHistory("u1", 7);

        verifyWindow(7);
        assertEquals(2, result.totalFetched());
        assertEquals(1, result.skippedDuplicates());
        assertEquals(1, result.newlyImported());
        assertEquals("222", result.importedSessions().getFirst().getStravaActivityId());
    }

    @Test
    void shorterReImport_keepsOldestImportedAt() {
        LocalDateTime oldestImported = LocalDateTime.now().minusDays(90);
        user.setStravaOldestImportedAt(oldestImported);

        service.importHistory("u1", 7);

        verifyWindow(7);
        assertEquals(oldestImported, user.getStravaOldestImportedAt());
    }

    @Test
    void import_activityHeldByAnotherAccount_isCountedAsError() {
        when(importedActivityLookup.find("u1", ActivityProvider.STRAVA, List.of("333")))
                .thenReturn(new ImportedActivityLookup.ImportedIds(Set.of(), Set.of("333")));
        when(stravaApiClient.fetchActivitiesBetween(any(), anyLong(), anyLong()))
                .thenReturn(List.of(activity(333L)));

        SyncResult result = service.importHistory("u1", 7);

        assertEquals(1, result.skippedErrors());
        assertEquals(0, result.newlyImported());
        verify(sessionService, never()).saveSession(any(), anyString(), anyBoolean());
    }

    @Test
    void import_mergedIntoSessionWithFit_doesNotFetchLaps() {
        var existing = new com.koval.trainingplannerbackend.training.history.CompletedSession();
        existing.setUserId("u1");
        existing.setGarminActivityId("g1");
        existing.setSportType("RUNNING");
        existing.setCompletedAt(LocalDateTime.of(2026, 12, 4, 7, 0));
        existing.setTotalDurationSeconds(1800);
        existing.setFitFileId("fit-1");
        when(sessionRepository.findByUserIdAndCompletedAtBetween(eq("u1"), any(), any()))
                .thenReturn(List.of(existing));
        when(sessionRepository.save(existing)).thenReturn(existing);
        when(stravaApiClient.fetchActivitiesBetween(any(), anyLong(), anyLong()))
                .thenReturn(List.of(activity(444L)));

        SyncResult result = service.importHistory("u1", 7);

        assertEquals(1, result.skippedDuplicates());
        assertEquals("444", existing.getStravaActivityId());
        verify(stravaApiClient, never()).fetchLaps(any(), anyString());
        verify(stravaApiClient, never()).fetchStreams(any(), anyString());
    }

    private static com.koval.trainingplannerbackend.training.history.CompletedSession stravaSession(String stravaId) {
        var s = new com.koval.trainingplannerbackend.training.history.CompletedSession();
        s.setStravaActivityId(stravaId);
        return s;
    }

    private static java.util.Map<String, Object> activity(long id) {
        return java.util.Map.of(
                "id", id,
                "name", "Run " + id,
                "type", "Run",
                "start_date", "2026-12-04T07:00:00Z",
                "elapsed_time", 1800,
                "moving_time", 1800,
                "distance", 6000.0);
    }

    @Test
    void notConnected_throws() {
        user.setStravaRefreshToken(null);

        assertThrows(IllegalStateException.class, () -> service.importHistory("u1", 30));
    }

    // ── importSingleActivity (webhook) ownership & dedupe ────────────────

    @Test
    void importSingleActivity_activityOfAnotherAthlete_isSkipped() {
        user.setStravaId("111");
        when(sessionRepository.existsByUserIdAndStravaActivityId("u1", "999")).thenReturn(false);
        when(stravaApiClient.fetchActivity(user, "999"))
                .thenReturn(java.util.Map.of("id", 999L, "athlete", java.util.Map.of("id", 222L)));

        service.importSingleActivity(user, "999");

        verify(sessionService, never()).saveSession(any(), anyString());
    }

    @Test
    void importSingleActivity_alreadyImportedForThisUser_doesNotFetch() {
        when(sessionRepository.existsByUserIdAndStravaActivityId("u1", "999")).thenReturn(true);

        service.importSingleActivity(user, "999");

        verify(stravaApiClient, never()).fetchActivity(any(), anyString());
    }

    @Test
    void isOwnedBy_matchesNumericAndStringAthleteIds() {
        user.setStravaId("111");
        assertTrue(StravaActivitySyncService.isOwnedBy(java.util.Map.of("athlete", java.util.Map.of("id", 111L)), user));
        assertTrue(StravaActivitySyncService.isOwnedBy(java.util.Map.of("athlete", java.util.Map.of("id", "111")), user));
        assertFalse(StravaActivitySyncService.isOwnedBy(java.util.Map.of("athlete", java.util.Map.of("id", 112L)), user));
        assertFalse(StravaActivitySyncService.isOwnedBy(java.util.Map.of(), user));
    }
}
