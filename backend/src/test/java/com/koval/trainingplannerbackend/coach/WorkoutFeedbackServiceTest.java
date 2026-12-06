package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.notification.NotificationService;
import com.koval.trainingplannerbackend.training.TrainingRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class WorkoutFeedbackServiceTest {

    @Mock private ScheduledWorkoutRepository repository;
    @Mock private ScheduledWorkoutAccessService accessService;
    @Mock private NotificationService notificationService;
    @Mock private UserRepository userRepository;
    @Mock private TrainingRepository trainingRepository;

    private WorkoutFeedbackService service;
    private ScheduledWorkout workout;

    @BeforeEach
    void setUp() {
        service = new WorkoutFeedbackService(repository, accessService, notificationService,
                userRepository, trainingRepository);
        workout = new ScheduledWorkout();
        workout.setId("sw-1");
        workout.setAthleteId("ath-1");
        workout.setAssignedBy("coach-1");
        workout.setTrainingId("t-1");
        when(accessService.requireAccessible(anyString(), eq("sw-1"))).thenReturn(workout);
        when(repository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(userRepository.findById(any())).thenReturn(Optional.empty());
        when(trainingRepository.findById(any())).thenReturn(Optional.empty());
    }

    @Test
    void saveFeedback_givenAthlete_storesItAndNotifiesTheCoachOnce() {
        ScheduledWorkout saved = service.saveFeedback("ath-1", "sw-1",
                new WorkoutFeedbackService.FeedbackRequest("  Legs heavy  ", 2, 8));

        assertEquals("Legs heavy", saved.getFeedback().comment());
        assertEquals(2, saved.getFeedback().feeling());
        assertEquals(8, saved.getFeedback().rpe());
        verify(notificationService).sendToUsers(eq(List.of("coach-1")), anyString(), anyString(), anyMap());

        service.saveFeedback("ath-1", "sw-1", new WorkoutFeedbackService.FeedbackRequest(null, 3, null));
        // Second save edits, no second notification.
        verify(notificationService).sendToUsers(eq(List.of("coach-1")), anyString(), anyString(), anyMap());
        assertNull(workout.getFeedback().comment());
    }

    @Test
    void saveFeedback_givenCoach_isForbidden() {
        assertThrows(ForbiddenOperationException.class, () -> service.saveFeedback("coach-1", "sw-1",
                new WorkoutFeedbackService.FeedbackRequest("ok", 4, null)));
        verify(repository, never()).save(any());
    }

    @Test
    void saveFeedback_givenStranger_propagatesAccessDenial() {
        when(accessService.requireAccessible("stranger", "sw-1"))
                .thenThrow(new ForbiddenOperationException("no"));
        assertThrows(ForbiddenOperationException.class, () -> service.saveFeedback("stranger", "sw-1",
                new WorkoutFeedbackService.FeedbackRequest("ok", 4, null)));
    }

    @Test
    void saveFeedback_givenSelfScheduledWorkout_doesNotNotify() {
        workout.setAssignedBy("ath-1");
        service.saveFeedback("ath-1", "sw-1", new WorkoutFeedbackService.FeedbackRequest(null, 5, null));
        verify(notificationService, never()).sendToUsers(any(), any(), any(), any());
    }

    @Test
    void validate_rejectsOutOfRangeAndEmptyFeedback() {
        assertThrows(ValidationException.class,
                () -> WorkoutFeedbackService.validate(new WorkoutFeedbackService.FeedbackRequest(null, 6, null)));
        assertThrows(ValidationException.class,
                () -> WorkoutFeedbackService.validate(new WorkoutFeedbackService.FeedbackRequest(null, null, 11)));
        assertThrows(ValidationException.class,
                () -> WorkoutFeedbackService.validate(new WorkoutFeedbackService.FeedbackRequest("  ", null, null)));
        assertThrows(ValidationException.class, () -> WorkoutFeedbackService.validate(
                new WorkoutFeedbackService.FeedbackRequest("x".repeat(2001), 3, null)));
    }

    @Test
    void validate_stampsUpdatedAt() {
        LocalDateTime before = LocalDateTime.now().minusSeconds(1);
        WorkoutFeedback f = WorkoutFeedbackService.validate(new WorkoutFeedbackService.FeedbackRequest(null, 1, 1));
        assertEquals(true, f.updatedAt().isAfter(before));
    }
}
