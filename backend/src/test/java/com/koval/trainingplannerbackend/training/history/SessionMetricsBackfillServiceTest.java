package com.koval.trainingplannerbackend.training.history;

import com.koval.trainingplannerbackend.auth.ThresholdReferenceChangedEvent;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.threshold.ThresholdHistoryRepository;
import com.koval.trainingplannerbackend.auth.threshold.ThresholdHistoryService;
import com.koval.trainingplannerbackend.auth.threshold.ThresholdHistoryEntry;
import com.koval.trainingplannerbackend.auth.threshold.ThresholdSource;
import com.koval.trainingplannerbackend.auth.threshold.ThresholdType;
import com.koval.trainingplannerbackend.auth.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.bson.Document;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.mongodb.core.BulkOperations;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class SessionMetricsBackfillServiceTest {

    private static final String USER_ID = "u1";

    @Mock
    private CompletedSessionRepository sessionRepository;
    @Mock
    private UserRepository userRepository;

    @Mock
    private ThresholdHistoryRepository historyRepository;
    @Mock
    private MongoTemplate mongoTemplate;
    @Mock
    private BulkOperations bulk;

    private AnalyticsService analyticsService;
    private SessionMetricsBackfillService service;

    @Test
    void heartRateSession_usesLthrValidOnTheSessionDate() {
        User user = new User();
        user.setId(USER_ID);
        user.setLthr(180); // current value
        CompletedSession s = new CompletedSession();
        s.setUserId(USER_ID);
        s.setSportType("RUNNING");
        s.setTotalDurationSeconds(3600);
        s.setAvgHR(153);
        s.setCompletedAt(java.time.LocalDateTime.of(2025, 3, 1, 9, 0));
        givenUserAndCandidates(user, s);
        givenBulkWrites();
        when(historyRepository.findByUserIdOrderByEffectiveFromAscRecordedAtAsc(USER_ID)).thenReturn(List.of(
                new ThresholdHistoryEntry(USER_ID, ThresholdType.LTHR, 170, java.time.LocalDate.of(2025, 1, 1),
                        ThresholdSource.ATHLETE, USER_ID),
                new ThresholdHistoryEntry(USER_ID, ThresholdType.LTHR, 180, java.time.LocalDate.of(2025, 9, 1),
                        ThresholdSource.ATHLETE, USER_ID)));

        service.backfillMissingMetrics(USER_ID);

        assertEquals(0.9, s.getIntensityFactor(), 0.001, "153 / 170, the LTHR in March");
        assertEquals(TssSource.HEART_RATE, s.getTssSource());
        verifySaved(s);
    }

    @BeforeEach
    void setUp() {
        ThresholdHistoryService history = new ThresholdHistoryService(historyRepository);
        analyticsService = spy(new AnalyticsService(sessionRepository, userRepository, history));
        service = new SessionMetricsBackfillService(sessionRepository, userRepository, analyticsService, history,
                mongoTemplate);
    }

    private User userWithFtp(Integer ftp) {
        User u = new User();
        u.setId(USER_ID);
        u.setFtp(ftp);
        return u;
    }

    private CompletedSession cyclingSession(double avgPower) {
        CompletedSession s = new CompletedSession();
        s.setUserId(USER_ID);
        s.setSportType("CYCLING");
        s.setTotalDurationSeconds(3600);
        s.setAvgPower(avgPower);
        return s;
    }

    private void givenUserAndCandidates(User user, CompletedSession... candidates) {
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        when(sessionRepository.findMetricsBackfillInputsByUserId(USER_ID))
                .thenReturn(List.of(candidates));
    }

    private void givenBulkWrites() {
        when(mongoTemplate.bulkOps(BulkOperations.BulkMode.ORDERED, CompletedSession.class)).thenReturn(bulk);
    }

    /** The recomputed load of {@code s} was written with a single $set of its four load fields. */
    private void verifySaved(CompletedSession s) {
        ArgumentCaptor<Update> update = ArgumentCaptor.forClass(Update.class);
        verify(bulk).updateOne(any(Query.class), update.capture());
        verify(bulk).execute();
        Document set = (Document) update.getValue().getUpdateObject().get("$set");
        assertEquals(s.getTss(), set.get("tss"));
        assertEquals(s.getIntensityFactor(), set.get("intensityFactor"));
        assertEquals(s.getTssFromRpe(), set.get("tssFromRpe"));
        assertEquals(s.getTssSource(), set.get("tssSource"));
        assertEquals(4, set.size());
        verify(sessionRepository, never()).save(any());
    }

    private void verifyNothingSaved() {
        verify(mongoTemplate, never()).bulkOps(any(BulkOperations.BulkMode.class), any(Class.class));
        verify(sessionRepository, never()).save(any());
    }

    @Test
    void nullTssSession_ftpNowSet_computesAndSaves() {
        CompletedSession s = cyclingSession(200);
        givenUserAndCandidates(userWithFtp(250), s);
        givenBulkWrites();

        service.backfillMissingMetrics(USER_ID);

        assertEquals(0.8, s.getIntensityFactor(), 0.001);
        assertEquals(64.0, s.getTss(), 0.1);
        assertEquals(Boolean.FALSE, s.getTssFromRpe());
        verifySaved(s);
        verify(analyticsService).recomputeAndSaveUserLoad(USER_ID);
    }

    @Test
    void rpeEstimatedSession_upgradedToPowerBasedTss() {
        CompletedSession s = cyclingSession(250);
        s.setRpe(5);
        s.setTss(54.2); // previous RPE-derived estimate
        s.setIntensityFactor(0.736);
        s.setTssFromRpe(true);
        givenUserAndCandidates(userWithFtp(250), s);
        givenBulkWrites();

        service.backfillMissingMetrics(USER_ID);

        assertEquals(1.0, s.getIntensityFactor(), 0.001);
        assertEquals(100.0, s.getTss(), 0.1);
        assertEquals(Boolean.FALSE, s.getTssFromRpe());
        verifySaved(s);
    }

    @Test
    void noPowerNoRpe_remainsNull_notSaved() {
        CompletedSession s = cyclingSession(0);
        givenUserAndCandidates(userWithFtp(250), s);

        service.backfillMissingMetrics(USER_ID);

        assertNull(s.getTss());
        verifyNothingSaved();
        verify(analyticsService, never()).recomputeAndSaveUserLoad(any());
    }

    @Test
    void rpeFallbackReproducesSameValues_notSaved() {
        // No power signal: recompute falls back to the same RPE estimate — no pointless write.
        CompletedSession s = cyclingSession(0);
        s.setRpe(7);
        s.setTss(72.2); // matches what the RPE fallback recomputes (IF 0.85 over 1h, rounded)
        s.setIntensityFactor(0.85);
        s.setTssFromRpe(true);
        givenUserAndCandidates(userWithFtp(250), s);

        service.backfillMissingMetrics(USER_ID);

        verifyNothingSaved();
        verify(analyticsService, never()).recomputeAndSaveUserLoad(any());
    }

    @Test
    void recomputeYieldsNothing_previousValuesRestored() {
        // RPE was cleared since the estimate was stored and there is no power signal:
        // the recompute produces nothing, so the stored estimate must survive.
        CompletedSession s = cyclingSession(0);
        s.setTss(54.2);
        s.setIntensityFactor(0.736);
        s.setTssFromRpe(true);
        givenUserAndCandidates(userWithFtp(250), s);

        service.backfillMissingMetrics(USER_ID);

        assertEquals(54.2, s.getTss(), 0.001);
        assertEquals(0.736, s.getIntensityFactor(), 0.001);
        assertEquals(Boolean.TRUE, s.getTssFromRpe());
        verifyNothingSaved();
    }

    @Test
    void unknownUser_doesNothing() {
        when(userRepository.findById(USER_ID)).thenReturn(Optional.empty());

        service.backfillMissingMetrics(USER_ID);

        verify(sessionRepository, never()).findMetricsBackfillInputsByUserId(any());
    }

    @Test
    void eventListener_delegatesAndSwallowsErrors() {
        when(userRepository.findById(USER_ID)).thenThrow(new IllegalStateException("boom"));

        assertDoesNotThrow(() ->
                service.onThresholdReferenceChanged(new ThresholdReferenceChangedEvent(USER_ID)));
    }
}
