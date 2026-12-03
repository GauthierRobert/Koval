package com.koval.trainingplannerbackend.training.history;

import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.club.session.ClubTrainingSessionRepository;
import com.koval.trainingplannerbackend.coach.CoachService;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutService;
import com.koval.trainingplannerbackend.goal.RaceGoalService;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.race.Race;
import com.koval.trainingplannerbackend.training.TrainingAccessService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Unit tests for {@link SessionService}: race classification and client-save sanitization. */
@ExtendWith(MockitoExtension.class)
class SessionServiceTest {

    private static final String USER_ID = "user-1";
    private static final String SESSION_ID = "sess-1";
    private static final String RACE_ID = "race-1";

    @Mock private CompletedSessionRepository repository;
    @Mock private AnalyticsService analyticsService;
    @Mock private UserRepository userRepository;
    @Mock private CoachService coachService;
    @Mock private ScheduledWorkoutService scheduledWorkoutService;
    @Mock private SessionAssociationService associationService;
    @Mock private ClubTrainingSessionRepository clubTrainingSessionRepository;
    @Mock private ApplicationEventPublisher eventPublisher;
    @Mock private SessionFitFileService fitFileService;
    @Mock private RaceGoalService raceGoalService;
    @Mock private TrainingAccessService trainingAccessService;

    private SessionService service;

    @BeforeEach
    void setUp() {
        service = new SessionService(repository, analyticsService, userRepository, coachService,
                scheduledWorkoutService, associationService, clubTrainingSessionRepository,
                eventPublisher, fitFileService, raceGoalService, trainingAccessService);
    }

    private CompletedSession ownedSession(String title) {
        CompletedSession session = new CompletedSession();
        session.setId(SESSION_ID);
        session.setUserId(USER_ID);
        session.setTitle(title);
        when(repository.findById(SESSION_ID)).thenReturn(Optional.of(session));
        when(repository.save(any(CompletedSession.class))).thenAnswer(i -> i.getArgument(0));
        return session;
    }

    private Race race(String title) {
        Race race = new Race();
        race.setId(RACE_ID);
        race.setTitle(title);
        return race;
    }

    @Test
    void classifyRace_asRace_overwritesTitleWithRaceNameAndBundles() {
        ownedSession("Morning Ride");
        when(raceGoalService.isRaceInGoals(USER_ID, RACE_ID)).thenReturn(true);
        when(raceGoalService.findGoalRace(USER_ID, RACE_ID)).thenReturn(race("Ironman Nice"));

        CompletedSession result = service.classifyRace(SESSION_ID, RACE_ID, RaceRole.RACE, USER_ID);

        assertEquals("Ironman Nice", result.getTitle());
        assertEquals(RACE_ID, result.getRaceId());
        assertEquals(RaceRole.RACE, result.getRaceRole());
        assertEquals("race-" + RACE_ID, result.getGroupId());
    }

    @Test
    void classifyRace_asWarmup_leavesTitleUntouched() {
        ownedSession("Morning Ride");
        when(raceGoalService.isRaceInGoals(USER_ID, RACE_ID)).thenReturn(true);

        CompletedSession result = service.classifyRace(SESSION_ID, RACE_ID, RaceRole.WARMUP, USER_ID);

        assertEquals("Morning Ride", result.getTitle());
        assertEquals(RACE_ID, result.getRaceId());
        assertEquals(RaceRole.WARMUP, result.getRaceRole());
        assertNull(result.getGroupId());
        verify(raceGoalService, never()).findGoalRace(any(), any());
    }

    @Test
    void unclassifyRace_clearsRaceFieldsAndRaceDerivedGroup() {
        CompletedSession session = ownedSession("Ironman Nice");
        session.setRaceId(RACE_ID);
        session.setRaceRole(RaceRole.RACE);
        session.setGroupId("race-" + RACE_ID);

        CompletedSession result = service.unclassifyRace(SESSION_ID, USER_ID);

        assertNull(result.getRaceId());
        assertNull(result.getRaceRole());
        assertNull(result.getGroupId());
        // Title is intentionally preserved — a prior RACE classification renamed it to the event.
        assertEquals("Ironman Nice", result.getTitle());
    }

    @Test
    void unclassifyRace_keepsUserSetBrickGroup() {
        CompletedSession session = ownedSession("Brick");
        session.setRaceId(RACE_ID);
        session.setRaceRole(RaceRole.WARMUP);
        session.setGroupId("brick-2026-06-01");

        CompletedSession result = service.unclassifyRace(SESSION_ID, USER_ID);

        assertNull(result.getRaceId());
        assertNull(result.getRaceRole());
        assertEquals("brick-2026-06-01", result.getGroupId());
    }

    // ── saveUploadedSession: server-owned fields ─────────────────────────

    private CompletedSession clientPayloadWithForeignPointers() {
        CompletedSession s = new CompletedSession();
        s.setTitle("Ride");
        s.setUserId("victim");
        s.setFitFileId("victim-gridfs-id");
        s.setFitGcsObject("fit/victim/abc.fit");
        s.setStravaActivityId("123456");
        s.setGarminActivityId("g1");
        s.setPolarActivityId("p1");
        s.setSuuntoActivityId("s1");
        s.setZwiftActivityId("z1");
        s.setNolioActivityId("n1");
        s.setClubSessionId("club-session");
        s.setRaceId("race-x");
        s.setSyntheticCompletion(true);
        return s;
    }

    @Test
    void saveUploadedSession_create_clearsServerOwnedFields() {
        when(repository.save(any(CompletedSession.class))).thenAnswer(i -> i.getArgument(0));
        CompletedSession payload = clientPayloadWithForeignPointers();

        CompletedSession saved = service.saveUploadedSession(payload, USER_ID);

        assertEquals(USER_ID, saved.getUserId());
        assertNull(saved.getFitFileId());
        assertNull(saved.getFitGcsObject());
        assertNull(saved.getStravaActivityId());
        assertNull(saved.getGarminActivityId());
        assertNull(saved.getPolarActivityId());
        assertNull(saved.getSuuntoActivityId());
        assertNull(saved.getZwiftActivityId());
        assertNull(saved.getNolioActivityId());
        assertNull(saved.getClubSessionId());
        assertNull(saved.getRaceId());
        assertNull(saved.getSyntheticCompletion());
    }

    @Test
    void saveUploadedSession_unknownId_isDroppedSoMongoAssignsOne() {
        when(repository.findById("forged")).thenReturn(Optional.empty());
        when(repository.save(any(CompletedSession.class))).thenAnswer(i -> i.getArgument(0));
        CompletedSession payload = clientPayloadWithForeignPointers();
        payload.setId("forged");

        CompletedSession saved = service.saveUploadedSession(payload, USER_ID);

        assertNull(saved.getId());
    }

    @Test
    void saveUploadedSession_updateOwnSession_keepsStoredServerOwnedFields() {
        CompletedSession stored = ownedSession("Old");
        stored.setFitFileId("own-fit");
        stored.setStravaActivityId("own-strava");
        CompletedSession payload = clientPayloadWithForeignPointers();
        payload.setId(SESSION_ID);

        CompletedSession saved = service.saveUploadedSession(payload, USER_ID);

        assertEquals(SESSION_ID, saved.getId());
        assertEquals("own-fit", saved.getFitFileId());
        assertEquals("own-strava", saved.getStravaActivityId());
        assertNull(saved.getFitGcsObject());
        assertEquals("Ride", saved.getTitle());
    }

    @Test
    void saveUploadedSession_otherUsersSession_isForbidden() {
        CompletedSession stored = new CompletedSession();
        stored.setId(SESSION_ID);
        stored.setUserId("someone-else");
        when(repository.findById(SESSION_ID)).thenReturn(Optional.of(stored));
        CompletedSession payload = clientPayloadWithForeignPointers();
        payload.setId(SESSION_ID);

        assertThrows(ForbiddenOperationException.class, () -> service.saveUploadedSession(payload, USER_ID));
        verify(repository, never()).save(any());
    }

    @Test
    void saveUploadedSession_unreadableTrainingId_isRejected() {
        CompletedSession payload = clientPayloadWithForeignPointers();
        payload.setTrainingId("foreign-training");
        when(trainingAccessService.loadReadable(USER_ID, "foreign-training"))
                .thenThrow(new AccessDeniedException("no"));

        assertThrows(AccessDeniedException.class, () -> service.saveUploadedSession(payload, USER_ID));
        verify(repository, never()).save(any());
    }

    @Test
    void saveUploadedSession_readableTrainingId_isKept() {
        when(repository.save(any(CompletedSession.class))).thenAnswer(i -> i.getArgument(0));
        CompletedSession payload = clientPayloadWithForeignPointers();
        payload.setTrainingId("own-training");

        CompletedSession saved = service.saveUploadedSession(payload, USER_ID);

        verify(trainingAccessService).loadReadable(USER_ID, "own-training");
        assertEquals("own-training", saved.getTrainingId());
    }
}
