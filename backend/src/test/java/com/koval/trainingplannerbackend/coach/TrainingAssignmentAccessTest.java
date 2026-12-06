package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.auth.UserRole;
import com.koval.trainingplannerbackend.club.ClubRepository;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipRepository;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipService;
import com.koval.trainingplannerbackend.notification.NotificationService;
import com.koval.trainingplannerbackend.training.TrainingAccessService;
import com.koval.trainingplannerbackend.training.TrainingRepository;
import com.koval.trainingplannerbackend.training.group.GroupService;
import com.koval.trainingplannerbackend.training.history.AnalyticsService;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import com.koval.trainingplannerbackend.training.received.ReceivedTrainingService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.*;

/** Client-supplied trainingIds must be readable before they are scheduled or assigned. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class TrainingAssignmentAccessTest {

    private static final LocalDate DATE = LocalDate.of(2026, 12, 10);

    @Mock private UserRepository userRepository;
    @Mock private ScheduledWorkoutRepository scheduledWorkoutRepository;
    @Mock private GroupService groupService;
    @Mock private CoachGroupService coachGroupService;
    @Mock private NotificationService notificationService;
    @Mock private ReceivedTrainingService receivedTrainingService;
    @Mock private ClubMembershipService clubMembershipService;
    @Mock private ClubMembershipRepository clubMembershipRepository;
    @Mock private ClubRepository clubRepository;
    @Mock private ApplicationEventPublisher eventPublisher;
    @Mock private AthleteAccessService athleteAccessService;
    @Mock private TrainingAccessService trainingAccessService;
    @Mock private TrainingRepository trainingRepository;
    @Mock private ScheduledWorkoutService scheduledWorkoutService;
    @Mock private CompletedSessionRepository completedSessionRepository;
    @Mock private AnalyticsService analyticsService;
    @Mock private ScheduledWorkoutEnrichmentService enrichmentService;
    @Mock private ScheduledWorkoutAccessService scheduledWorkoutAccessService;

    private CoachService coachService;
    private ScheduleService scheduleService;

    @BeforeEach
    void setUp() {
        coachService = new CoachService(userRepository, scheduledWorkoutRepository, groupService,
                coachGroupService, notificationService, receivedTrainingService, clubMembershipService,
                clubMembershipRepository, clubRepository, eventPublisher, athleteAccessService,
                trainingAccessService);
        scheduleService = new ScheduleService(scheduledWorkoutRepository, trainingRepository,
                scheduledWorkoutService, completedSessionRepository, analyticsService, notificationService,
                userRepository, enrichmentService, eventPublisher, trainingAccessService,
                scheduledWorkoutAccessService);
        User coach = new User();
        coach.setId("coach-1");
        coach.setRole(UserRole.COACH);
        coach.setDisplayName("Coach");
        when(userRepository.findById("coach-1")).thenReturn(Optional.of(coach));
        when(groupService.getAthleteIdsForCoach("coach-1")).thenReturn(List.of("ath-1"));
        when(trainingAccessService.loadReadable(any(), org.mockito.ArgumentMatchers.eq("t-foreign")))
                .thenThrow(new AccessDeniedException("no"));
    }

    @Test
    void assignTraining_foreignTraining_isRejectedBeforeAnyWrite() {
        assertThrows(AccessDeniedException.class, () -> coachService.assignTraining(
                "coach-1", "t-foreign", List.of("ath-1"), DATE, null, null));
        verify(scheduledWorkoutRepository, never()).saveAll(anyList());
        verifyNoInteractions(receivedTrainingService);
    }

    @Test
    void selfAssignTraining_foreignTraining_isRejected() {
        assertThrows(AccessDeniedException.class,
                () -> coachService.selfAssignTraining("coach-1", "t-foreign", DATE, null));
        verify(scheduledWorkoutRepository, never()).save(any());
    }

    @Test
    void scheduleWorkout_foreignTraining_isRejected() {
        assertThrows(AccessDeniedException.class, () -> scheduleService.scheduleWorkout(
                "ath-1", new ScheduleRequest("t-foreign", DATE, null)));
        verify(scheduledWorkoutRepository, never()).save(any());
    }

    @Test
    void rescheduleWorkout_givenCoachOfAthleteWhoDidNotAssign_movesMissedWorkoutBackToPending() {
        ScheduledWorkout sw = new ScheduledWorkout();
        sw.setId("sw-1");
        sw.setAthleteId("ath-1");
        sw.setAssignedBy("ath-1");
        sw.setStatus(ScheduleStatus.MISSED);
        when(scheduledWorkoutAccessService.requireAccessible("coach-2", "sw-1")).thenReturn(sw);
        when(scheduledWorkoutRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        scheduleService.rescheduleWorkout("coach-2", "sw-1", DATE);

        assertEquals(DATE, sw.getScheduledDate());
        assertEquals(ScheduleStatus.PENDING, sw.getStatus());
    }

    @Test
    void rescheduleWorkout_givenCallerWithoutAccess_isRejected() {
        when(scheduledWorkoutAccessService.requireAccessible("stranger", "sw-1"))
                .thenThrow(new com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException("no"));
        assertThrows(com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException.class,
                () -> scheduleService.rescheduleWorkout("stranger", "sw-1", DATE));
        verify(scheduledWorkoutRepository, never()).save(any());
    }

    @Test
    void rescheduleWorkout_givenCompletedWorkout_isRejected() {
        ScheduledWorkout sw = new ScheduledWorkout();
        sw.setId("sw-1");
        sw.setAthleteId("ath-1");
        sw.setStatus(ScheduleStatus.COMPLETED);
        when(scheduledWorkoutAccessService.requireAccessible("ath-1", "sw-1")).thenReturn(sw);
        assertThrows(com.koval.trainingplannerbackend.config.exceptions.ValidationException.class,
                () -> scheduleService.rescheduleWorkout("ath-1", "sw-1", DATE));
    }

    @Test
    void isCoachOfAthlete_delegatesToAthleteAccessService() {
        when(athleteAccessService.isCoachOfAthlete("coach-1", "ath-1")).thenReturn(true);
        when(athleteAccessService.isDirectCoachOfAthlete("coach-1", "ath-2")).thenReturn(false);

        assertTrue(coachService.isCoachOfAthlete("coach-1", "ath-1"));
        assertFalse(coachService.isDirectCoachOfAthlete("coach-1", "ath-2"));
    }
}
