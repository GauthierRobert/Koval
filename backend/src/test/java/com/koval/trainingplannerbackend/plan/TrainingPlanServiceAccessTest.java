package com.koval.trainingplannerbackend.plan;

import com.koval.trainingplannerbackend.coach.CoachService;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.notification.NotificationService;
import com.koval.trainingplannerbackend.training.TrainingAccessService;
import com.koval.trainingplannerbackend.training.TrainingRepository;
import com.koval.trainingplannerbackend.training.model.CyclingTraining;
import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.received.ReceivedTrainingService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.time.DayOfWeek;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** Access checks on client-supplied trainingIds / athleteIds in {@link TrainingPlanService}. */
@ExtendWith(MockitoExtension.class)
class TrainingPlanServiceAccessTest {

    private static final String USER = "coach-1";

    @Mock private TrainingPlanRepository planRepository;
    @Mock private TrainingRepository trainingRepository;
    @Mock private NotificationService notificationService;
    @Mock private ReceivedTrainingService receivedTrainingService;
    @Mock private PlanScheduleSyncService scheduleSyncService;
    @Mock private CoachService coachService;
    @Mock private TrainingAccessService trainingAccessService;

    private TrainingPlanService service;

    @BeforeEach
    void setUp() {
        service = new TrainingPlanService(planRepository, trainingRepository, notificationService,
                receivedTrainingService, scheduleSyncService, coachService, trainingAccessService);
    }

    private static Training training(String id, String owner) {
        Training t = new CyclingTraining();
        t.setId(id);
        t.setCreatedBy(owner);
        return t;
    }

    private static TrainingPlan planWith(String... trainingIds) {
        PlanDay day = new PlanDay();
        day.setDayOfWeek(DayOfWeek.MONDAY);
        day.setTrainingIds(new ArrayList<>(List.of(trainingIds)));
        day.setScheduledWorkoutIds(new ArrayList<>(List.of("forged-sw")));
        PlanWeek week = new PlanWeek();
        week.setWeekNumber(1);
        week.setDays(new ArrayList<>(List.of(day)));
        TrainingPlan plan = new TrainingPlan();
        plan.setId("client-id");
        plan.setTitle("Plan");
        plan.setWeeks(new ArrayList<>(List.of(week)));
        return plan;
    }

    @Test
    void createPlan_withUnreadableTraining_isRejected() {
        Training foreign = training("t-foreign", "victim");
        when(trainingRepository.findSummariesByIdIn(List.of("t-foreign"))).thenReturn(List.of(foreign));
        when(trainingAccessService.canReadAll(eq(USER), argThat(c -> c.contains(foreign)))).thenReturn(Set.of());

        assertThrows(AccessDeniedException.class, () -> service.createPlan(planWith("t-foreign"), USER));
        verify(planRepository, never()).save(any());
    }

    @Test
    void createPlan_withMissingTraining_isNotFound() {
        when(trainingRepository.findSummariesByIdIn(List.of("t-missing"))).thenReturn(List.of());

        assertThrows(ResourceNotFoundException.class, () -> service.createPlan(planWith("t-missing"), USER));
    }

    @Test
    void createPlan_withUncoachedAthlete_isRejected() {
        TrainingPlan plan = planWith();
        plan.setAthleteIds(new ArrayList<>(List.of("stranger")));
        when(coachService.coachedAmong(USER, List.of("stranger"))).thenReturn(Set.of());

        assertThrows(ForbiddenOperationException.class, () -> service.createPlan(plan, USER));
        verify(planRepository, never()).save(any());
    }

    @Test
    void createPlan_resetsServerOwnedFields() {
        Training own = training("t-own", USER);
        when(trainingRepository.findSummariesByIdIn(List.of("t-own"))).thenReturn(List.of(own));
        when(trainingAccessService.canReadAll(eq(USER), any())).thenReturn(Set.of("t-own"));
        when(planRepository.save(any(TrainingPlan.class))).thenAnswer(i -> i.getArgument(0));
        TrainingPlan plan = planWith("t-own");
        plan.setStatus(PlanStatus.ACTIVE);
        plan.setCreatedBy("someone-else");

        TrainingPlan saved = service.createPlan(plan, USER);

        assertNull(saved.getId());
        assertEquals(USER, saved.getCreatedBy());
        assertEquals(PlanStatus.DRAFT, saved.getStatus());
        assertTrue(saved.getWeeks().getFirst().getDays().getFirst().getScheduledWorkoutIds().isEmpty());
    }

    @Test
    void updatePlan_onlyChecksNewlyAddedTrainings() {
        TrainingPlan existing = planWith("t-legacy");
        existing.setId("plan-1");
        existing.setCreatedBy(USER);
        existing.setStatus(PlanStatus.DRAFT);
        when(planRepository.findById("plan-1")).thenReturn(Optional.of(existing));
        Training foreign = training("t-new", "victim");
        when(trainingRepository.findSummariesByIdIn(List.of("t-new"))).thenReturn(List.of(foreign));
        when(trainingAccessService.canReadAll(eq(USER), any())).thenReturn(Set.of());

        assertThrows(AccessDeniedException.class,
                () -> service.updatePlan("plan-1", planWith("t-legacy", "t-new"), USER));
        verify(trainingAccessService, never()).canReadAll(eq(USER),
                argThat(c -> c.stream().anyMatch(t -> "t-legacy".equals(t.getId()))));
    }

    @Test
    void populatePlan_hidesTrainingsTheOwnerCannotRead() {
        TrainingPlan plan = planWith("t-own", "t-foreign");
        plan.setId("plan-1");
        plan.setCreatedBy(USER);
        when(planRepository.findById("plan-1")).thenReturn(Optional.of(plan));
        Training own = training("t-own", USER);
        Training foreign = training("t-foreign", "victim");
        when(trainingRepository.findAllById(anyList())).thenReturn(List.of(own, foreign));
        when(trainingAccessService.canRead(USER, own)).thenReturn(true);
        when(trainingAccessService.canRead(USER, foreign)).thenReturn(false);

        TrainingPlanPopulated populated = service.populatePlan("plan-1", USER);

        Map<String, Training> resolved = new java.util.HashMap<>();
        populated.weeks().forEach(w -> w.days().forEach(d -> d.trainings().forEach(t -> resolved.put(t.getId(), t))));
        assertTrue(resolved.containsKey("t-own"));
        assertFalse(resolved.containsKey("t-foreign"));
    }
}
