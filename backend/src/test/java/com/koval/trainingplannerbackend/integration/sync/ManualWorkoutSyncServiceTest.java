package com.koval.trainingplannerbackend.integration.sync;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.coach.ScheduleStatus;
import com.koval.trainingplannerbackend.coach.ScheduledWorkout;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutAccessService;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutRepository;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.integration.sync.events.WorkoutSyncUpdatedEvent;
import com.koval.trainingplannerbackend.training.model.CyclingTraining;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ManualWorkoutSyncServiceTest {

    private static final WorkoutSyncSourceType TYPE = WorkoutSyncSourceType.SCHEDULED_WORKOUT;

    private final WorkoutSyncRecordRepository records = mock(WorkoutSyncRecordRepository.class);
    private final WorkoutSyncPayloadResolver resolver = mock(WorkoutSyncPayloadResolver.class);
    private final WorkoutSyncExecutor executor = mock(WorkoutSyncExecutor.class);
    private final ScheduledWorkoutAccessService access = mock(ScheduledWorkoutAccessService.class);
    private final UserRepository users = mock(UserRepository.class);
    private final ScheduledWorkoutRepository scheduled = mock(ScheduledWorkoutRepository.class);
    private final WorkoutSyncProvider garmin = mock(WorkoutSyncProvider.class);
    private final WorkoutSyncDispatcher dispatcher =
            new WorkoutSyncDispatcher(List.of(garmin), records, resolver, executor, users, scheduled);
    private final ManualWorkoutSyncService service =
            new ManualWorkoutSyncService(dispatcher, resolver, executor, records, access, users);

    private final User athlete = new User();
    private final ScheduledWorkout workout = new ScheduledWorkout();
    private final WorkoutSyncPayload payload = new WorkoutSyncPayload("a1", TYPE, "sw1", new CyclingTraining(),
            LocalDate.now().plusDays(1), "Threshold", null);

    @BeforeEach
    void setUp() {
        athlete.setId("a1");
        workout.setId("sw1");
        workout.setAthleteId("a1");
        workout.setScheduledDate(LocalDate.now().plusDays(1));
        workout.setStatus(ScheduleStatus.PENDING);
        when(access.requireAccessible(any(), any())).thenReturn(workout);
        when(users.findById("a1")).thenReturn(Optional.of(athlete));
        when(resolver.resolve("a1", TYPE, "sw1")).thenReturn(Optional.of(payload));
        when(garmin.providerId()).thenReturn("garmin");
        when(garmin.isConnected(athlete)).thenReturn(true);
        when(garmin.isEnabled(athlete)).thenReturn(false);
        when(garmin.handles(any())).thenReturn(true);
        when(records.findByAthleteIdAndSourceTypeAndSourceIdAndProviderId("a1", TYPE, "sw1", "garmin"))
                .thenReturn(Optional.empty());
    }

    @Test
    void send_withAutoPushOff_pushesThroughTheExecutor() {
        WorkoutSyncRecord synced = new WorkoutSyncRecord("a1", TYPE, "sw1", "garmin");
        synced.setStatus(WorkoutSyncStatus.SYNCED);
        when(executor.upsert(garmin, athlete, payload, true)).thenReturn(synced);

        WorkoutSyncTargetResponse response = service.send("a1", "sw1", "garmin");

        assertEquals(WorkoutSyncStatus.SYNCED, response.status());
        assertFalse(response.autoPush());
    }

    @Test
    void send_byACoach_isForbidden() {
        assertThrows(ForbiddenOperationException.class, () -> service.send("coach", "sw1", "garmin"));
        verify(executor, never()).upsert(any(), any(), any());
    }

    @Test
    void send_pastWorkout_isRejected() {
        workout.setScheduledDate(LocalDate.now().minusDays(1));

        assertThrows(ValidationException.class, () -> service.send("a1", "sw1", "garmin"));
        verify(executor, never()).upsert(any(), any(), any());
    }

    @Test
    void send_disconnectedProvider_isRejected() {
        when(garmin.isConnected(athlete)).thenReturn(false);

        assertThrows(ValidationException.class, () -> service.send("a1", "sw1", "garmin"));
    }

    @Test
    void targets_listsConnectedProvidersWithTheirStatus() {
        List<WorkoutSyncTargetResponse> targets = service.targets("a1", "sw1");

        assertEquals(1, targets.size());
        assertEquals("garmin", targets.getFirst().providerId());
        assertNull(targets.getFirst().status());
    }

    @Test
    void update_ofAWorkoutSentByHand_refreshesItsCopyEvenWithAutoPushOff() {
        WorkoutSyncRecord copy = new WorkoutSyncRecord("a1", TYPE, "sw1", "garmin");
        copy.setStatus(WorkoutSyncStatus.SYNCED);
        when(records.findByAthleteIdAndSourceTypeAndSourceId("a1", TYPE, "sw1")).thenReturn(List.of(copy));

        dispatcher.onUpdated(new WorkoutSyncUpdatedEvent("a1", TYPE, "sw1"));

        verify(executor).upsert(garmin, athlete, payload);
    }

    @Test
    void update_ofAWorkoutNeverSent_skipsAProviderWithAutoPushOff() {
        when(records.findByAthleteIdAndSourceTypeAndSourceId("a1", TYPE, "sw1")).thenReturn(List.of());

        dispatcher.onUpdated(new WorkoutSyncUpdatedEvent("a1", TYPE, "sw1"));

        verify(executor, never()).upsert(any(), any(), any());
    }
}
