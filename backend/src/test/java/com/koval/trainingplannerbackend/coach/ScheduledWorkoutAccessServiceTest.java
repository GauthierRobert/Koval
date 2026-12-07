package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ScheduledWorkoutAccessServiceTest {

    @Mock
    private ScheduledWorkoutRepository repository;
    @Mock
    private CoachService coachService;

    private ScheduledWorkoutAccessService service;

    @BeforeEach
    void setUp() {
        service = new ScheduledWorkoutAccessService(repository, coachService);
    }

    private ScheduledWorkout workout(String athleteId, String assignedBy) {
        ScheduledWorkout sw = new ScheduledWorkout();
        sw.setId("sw-1");
        sw.setAthleteId(athleteId);
        sw.setAssignedBy(assignedBy);
        return sw;
    }

    @Test
    void requireAccessible_givenOwnerAthlete_returnsWorkout() {
        ScheduledWorkout sw = workout("athlete-1", "coach-1");
        when(repository.findById("sw-1")).thenReturn(Optional.of(sw));
        assertSame(sw, service.requireAccessible("athlete-1", "sw-1"));
    }

    @Test
    void requireAccessible_givenAssigner_returnsWorkout() {
        ScheduledWorkout sw = workout("athlete-1", "coach-1");
        when(repository.findById("sw-1")).thenReturn(Optional.of(sw));
        assertSame(sw, service.requireAccessible("coach-1", "sw-1"));
    }

    @Test
    void requireAccessible_givenCoachOfAthlete_returnsWorkout() {
        ScheduledWorkout sw = workout("athlete-1", "athlete-1");
        when(repository.findById("sw-1")).thenReturn(Optional.of(sw));
        when(coachService.isCoachOfAthlete("coach-2", "athlete-1")).thenReturn(true);
        assertSame(sw, service.requireAccessible("coach-2", "sw-1"));
    }

    @Test
    void requireAccessible_givenStranger_throwsForbidden() {
        when(repository.findById("sw-1")).thenReturn(Optional.of(workout("athlete-1", "coach-1")));
        when(coachService.isCoachOfAthlete("stranger", "athlete-1")).thenReturn(false);
        assertThrows(ForbiddenOperationException.class, () -> service.requireAccessible("stranger", "sw-1"));
    }

    @Test
    void requireAccessible_givenUnknownId_throwsNotFound() {
        when(repository.findById("missing")).thenReturn(Optional.empty());
        assertThrows(ResourceNotFoundException.class, () -> service.requireAccessible("athlete-1", "missing"));
    }

    @Test
    void requireAthleteAccess_givenSelf_doesNotConsultCoachService() {
        service.requireAthleteAccess("athlete-1", "athlete-1");
    }

    @Test
    void requireAthleteAccessAll_givenSelfAndCoachedAthletes_passesWithOneBatchCheck() {
        when(coachService.coachedAmong("coach-1", List.of("ath-1", "ath-2")))
                .thenReturn(Set.of("ath-1", "ath-2"));
        service.requireAthleteAccessAll("coach-1", List.of("coach-1", "ath-1", "ath-2"));
    }

    @Test
    void requireAthleteAccessAll_givenStrangerOrNull_throwsForbidden() {
        when(coachService.coachedAmong("coach-1", List.of("ath-1", "stranger"))).thenReturn(Set.of("ath-1"));
        assertThrows(ForbiddenOperationException.class,
                () -> service.requireAthleteAccessAll("coach-1", List.of("ath-1", "stranger")));
        assertThrows(ForbiddenOperationException.class,
                () -> service.requireAthleteAccessAll("coach-1", java.util.Arrays.asList("coach-1", null)));
    }
}
