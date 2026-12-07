package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.notification.NotificationService;
import com.koval.trainingplannerbackend.training.TrainingAccessService;
import com.koval.trainingplannerbackend.training.group.Group;
import com.koval.trainingplannerbackend.training.group.GroupService;
import com.koval.trainingplannerbackend.training.received.ReceivedTrainingOrigin;
import com.koval.trainingplannerbackend.training.received.ReceivedTrainingService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class CoachBulkScheduleServiceTest {

    private static final LocalDate SOURCE_MONDAY = LocalDate.of(2026, 11, 30);
    private static final LocalDate TARGET_MONDAY = LocalDate.of(2026, 12, 14);

    @Mock private ScheduledWorkoutRepository repository;
    @Mock private ScheduledWorkoutAccessService accessService;
    @Mock private TrainingAccessService trainingAccessService;
    @Mock private GroupService groupService;
    @Mock private CoachService coachService;
    @Mock private NotificationService notificationService;
    @Mock private UserRepository userRepository;
    @Mock private ApplicationEventPublisher eventPublisher;
    @Mock private ReceivedTrainingService receivedTrainingService;

    private CoachBulkScheduleService service;

    @BeforeEach
    void setUp() {
        service = new CoachBulkScheduleService(repository, accessService, trainingAccessService, groupService,
                coachService, notificationService, userRepository, eventPublisher, receivedTrainingService);
        when(repository.saveAll(anyList())).thenAnswer(inv -> {
            List<ScheduledWorkout> in = inv.getArgument(0);
            for (int i = 0; i < in.size(); i++) in.get(i).setId("new-" + i);
            return in;
        });
        when(userRepository.findById(any())).thenReturn(Optional.empty());
    }

    private static ScheduledWorkout source(String trainingId, LocalDate date, ScheduleStatus status) {
        ScheduledWorkout sw = new ScheduledWorkout();
        sw.setId("src-" + trainingId + date);
        sw.setAthleteId("ath-1");
        sw.setTrainingId(trainingId);
        sw.setScheduledDate(date);
        sw.setStatus(status);
        sw.setPlanId("plan-1");
        sw.setNotes("easy");
        sw.setFeedback(new WorkoutFeedback("ok", 3, null, null));
        return sw;
    }

    @SuppressWarnings("unchecked")
    @Test
    void copyWeek_shiftsWeekdaysToOtherAthletesAsFreshPendingWorkouts() {
        when(repository.findByAthleteIdAndScheduledDateBetween("ath-1", SOURCE_MONDAY.minusDays(1),
                SOURCE_MONDAY.plusDays(7))).thenReturn(List.of(
                source("t-1", SOURCE_MONDAY, ScheduleStatus.COMPLETED),
                source("t-2", SOURCE_MONDAY.plusDays(3), ScheduleStatus.MISSED),
                source("t-x", SOURCE_MONDAY.plusDays(7), ScheduleStatus.PENDING))); // next week, ignored

        var result = service.copyWeek("coach-1", new CoachBulkScheduleService.CopyWeekRequest(
                "ath-1", SOURCE_MONDAY.plusDays(2), TARGET_MONDAY.plusDays(4), List.of("ath-2", "ath-3")));

        assertEquals(4, result.created());
        assertEquals(0, result.skipped());
        ArgumentCaptor<List<ScheduledWorkout>> captor = ArgumentCaptor.forClass(List.class);
        verify(repository).saveAll(captor.capture());
        List<ScheduledWorkout> copies = captor.getValue();
        assertTrue(copies.stream().allMatch(c -> c.getStatus() == ScheduleStatus.PENDING
                && "coach-1".equals(c.getAssignedBy()) && c.getPlanId() == null && c.getFeedback() == null
                && "easy".equals(c.getNotes())));
        assertEquals(List.of(TARGET_MONDAY, TARGET_MONDAY, TARGET_MONDAY.plusDays(3), TARGET_MONDAY.plusDays(3)),
                copies.stream().map(ScheduledWorkout::getScheduledDate).toList());
        // Source first, then the targets in order.
        verify(accessService).requireAthleteAccessAll("coach-1", List.of("ath-1", "ath-2", "ath-3"));
        verify(receivedTrainingService).createReceivedTrainingsForAll(eq(List.of("t-1", "t-2")),
                eq(List.of("ath-2", "ath-3")), eq("coach-1"), eq(ReceivedTrainingOrigin.COACH_GROUP),
                isNull(), isNull());
    }

    @Test
    void copyWeek_givenUnreadableTraining_skipsIt() {
        when(repository.findByAthleteIdAndScheduledDateBetween(any(), any(), any())).thenReturn(List.of(
                source("t-1", SOURCE_MONDAY, ScheduleStatus.PENDING),
                source("t-private", SOURCE_MONDAY.plusDays(1), ScheduleStatus.PENDING)));
        when(trainingAccessService.loadReadable("coach-1", "t-private")).thenThrow(new AccessDeniedException("no"));

        var result = service.copyWeek("coach-1", new CoachBulkScheduleService.CopyWeekRequest(
                "ath-1", SOURCE_MONDAY, TARGET_MONDAY, null));

        assertEquals(1, result.created());
        assertEquals(1, result.skipped());
    }

    @Test
    void copyWeek_givenTargetAthleteOfAnotherCoach_isForbiddenBeforeAnyWrite() {
        doThrow(new ForbiddenOperationException("no")).when(accessService)
                .requireAthleteAccessAll("coach-1", List.of("ath-1", "stranger"));

        assertThrows(ForbiddenOperationException.class, () -> service.copyWeek("coach-1",
                new CoachBulkScheduleService.CopyWeekRequest("ath-1", SOURCE_MONDAY, TARGET_MONDAY,
                        List.of("stranger"))));
        verify(repository, never()).saveAll(anyList());
    }

    @Test
    void copyWeek_givenSameWeekAndAthlete_isRejected() {
        assertThrows(ValidationException.class, () -> service.copyWeek("coach-1",
                new CoachBulkScheduleService.CopyWeekRequest("ath-1", SOURCE_MONDAY, SOURCE_MONDAY.plusDays(2),
                        null)));
    }

    @Test
    void assignToGroup_givenOwnGroup_assignsToEveryMember() {
        Group group = new Group();
        group.setId("g-1");
        group.setCoachId("coach-1");
        group.setAthleteIds(new ArrayList<>(List.of("ath-1", "ath-2")));
        when(groupService.getGroupById("g-1")).thenReturn(group);

        service.assignToGroup("coach-1",
                new CoachBulkScheduleService.AssignGroupRequest("g-1", "t-1", TARGET_MONDAY, null));

        verify(coachService).assignTraining("coach-1", "t-1", List.of("ath-1", "ath-2"), TARGET_MONDAY, null, "g-1");
    }

    @Test
    void assignToGroup_givenOtherCoachsGroup_isForbidden() {
        Group group = new Group();
        group.setId("g-1");
        group.setCoachId("coach-2");
        group.getAthleteIds().add("ath-1");
        when(groupService.getGroupById("g-1")).thenReturn(group);

        assertThrows(ForbiddenOperationException.class, () -> service.assignToGroup("coach-1",
                new CoachBulkScheduleService.AssignGroupRequest("g-1", "t-1", TARGET_MONDAY, null)));
        verify(coachService, never()).assignTraining(any(), any(), any(), any(), any(), any());
    }
}
