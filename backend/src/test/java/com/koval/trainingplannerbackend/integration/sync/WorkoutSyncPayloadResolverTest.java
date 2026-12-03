package com.koval.trainingplannerbackend.integration.sync;

import com.koval.trainingplannerbackend.club.group.ClubGroupRepository;
import com.koval.trainingplannerbackend.club.session.ClubTrainingSessionRepository;
import com.koval.trainingplannerbackend.coach.ScheduledWorkout;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutRepository;
import com.koval.trainingplannerbackend.training.TrainingAccessService;
import com.koval.trainingplannerbackend.training.TrainingRepository;
import com.koval.trainingplannerbackend.training.model.CyclingTraining;
import com.koval.trainingplannerbackend.training.model.Training;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.time.LocalDate;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/** The resolver must not push a training the scheduler cannot read to the athlete's devices. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class WorkoutSyncPayloadResolverTest {

    @Mock private ScheduledWorkoutRepository scheduledWorkoutRepository;
    @Mock private ClubTrainingSessionRepository clubSessionRepository;
    @Mock private ClubGroupRepository clubGroupRepository;
    @Mock private TrainingRepository trainingRepository;
    @Mock private TrainingAccessService trainingAccessService;

    private WorkoutSyncPayloadResolver resolver;
    private Training training;

    @BeforeEach
    void setUp() {
        resolver = new WorkoutSyncPayloadResolver(scheduledWorkoutRepository, clubSessionRepository,
                clubGroupRepository, trainingRepository, trainingAccessService);
        training = new CyclingTraining();
        training.setId("t-1");
        training.setTitle("Intervals");
        training.setCreatedBy("victim");
        when(trainingRepository.findById("t-1")).thenReturn(Optional.of(training));
    }

    private void scheduled(String athleteId, String assignedBy) {
        ScheduledWorkout sw = new ScheduledWorkout();
        sw.setId("sw-1");
        sw.setTrainingId("t-1");
        sw.setAthleteId(athleteId);
        sw.setAssignedBy(assignedBy);
        sw.setScheduledDate(LocalDate.now());
        when(scheduledWorkoutRepository.findById("sw-1")).thenReturn(Optional.of(sw));
    }

    @Test
    void readableBySchedulerResolves() {
        scheduled("ath-1", "coach-1");
        when(trainingAccessService.canRead("coach-1", training)).thenReturn(true);

        assertTrue(resolver.resolve("ath-1", WorkoutSyncSourceType.SCHEDULED_WORKOUT, "sw-1").isPresent());
    }

    @Test
    void unreadableBySchedulerIsSkipped() {
        scheduled("ath-1", "coach-1");
        when(trainingAccessService.canRead("coach-1", training)).thenReturn(false);

        assertTrue(resolver.resolve("ath-1", WorkoutSyncSourceType.SCHEDULED_WORKOUT, "sw-1").isEmpty());
    }

    @Test
    void scheduledWorkoutOfAnotherAthleteIsSkipped() {
        scheduled("someone-else", "coach-1");
        when(trainingAccessService.canRead("coach-1", training)).thenReturn(true);

        assertTrue(resolver.resolve("ath-1", WorkoutSyncSourceType.SCHEDULED_WORKOUT, "sw-1").isEmpty());
    }
}
