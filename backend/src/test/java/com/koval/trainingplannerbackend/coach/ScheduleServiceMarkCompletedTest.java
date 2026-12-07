package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.notification.NotificationService;
import com.koval.trainingplannerbackend.training.TrainingAccessService;
import com.koval.trainingplannerbackend.training.TrainingRepository;
import com.koval.trainingplannerbackend.training.history.AnalyticsService;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.context.ApplicationEventPublisher;

import java.util.List;
import java.util.Optional;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** A workout linked to a recorded session keeps it; one linked to a synthetic session gets a new one. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ScheduleServiceMarkCompletedTest {

    @Mock private ScheduledWorkoutRepository scheduledWorkoutRepository;
    @Mock private TrainingRepository trainingRepository;
    @Mock private ScheduledWorkoutService scheduledWorkoutService;
    @Mock private CompletedSessionRepository completedSessionRepository;
    @Mock private AnalyticsService analyticsService;
    @Mock private NotificationService notificationService;
    @Mock private UserRepository userRepository;
    @Mock private ScheduledWorkoutEnrichmentService enrichmentService;
    @Mock private ApplicationEventPublisher eventPublisher;
    @Mock private TrainingAccessService trainingAccessService;
    @Mock private ScheduledWorkoutAccessService accessService;

    private ScheduleService service;
    private ScheduledWorkout workout;

    @BeforeEach
    void setUp() {
        service = new ScheduleService(scheduledWorkoutRepository, trainingRepository, scheduledWorkoutService,
                completedSessionRepository, analyticsService, notificationService, userRepository,
                enrichmentService, eventPublisher, trainingAccessService, accessService);
        workout = new ScheduledWorkout();
        workout.setId("w1");
        workout.setAthleteId("a1");
        workout.setTrainingId("t1");
        workout.setSessionId("s1");
        workout.setTss(55);
        workout.setIntensityFactor(0.8);
        when(scheduledWorkoutRepository.findById("w1")).thenReturn(Optional.of(workout));
        when(trainingRepository.findSummariesByIdIn(any())).thenReturn(List.of());
        when(completedSessionRepository.save(any())).thenAnswer(inv -> {
            CompletedSession s = inv.getArgument(0);
            s.setId("new");
            return s;
        });
    }

    @Test
    void recordedSession_isKept() {
        // Missing session, or syntheticCompletion false/null: the query does not match.
        when(completedSessionRepository.existsByIdAndSyntheticCompletionTrue("s1")).thenReturn(false);

        service.markCompleted("w1");

        verify(scheduledWorkoutService).markCompleted(workout, 55, 0.8, "s1");
        verify(completedSessionRepository, never()).deleteById(anyString());
        verify(completedSessionRepository, never()).save(any());
    }

    @Test
    void syntheticSession_isReplaced() {
        when(completedSessionRepository.existsByIdAndSyntheticCompletionTrue("s1")).thenReturn(true);

        service.markCompleted("w1");

        verify(completedSessionRepository).deleteById("s1");
        verify(completedSessionRepository).save(any());
        verify(completedSessionRepository, never()).findById(anyString());
    }
}
