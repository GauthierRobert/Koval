package com.koval.trainingplannerbackend.integration.library;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.training.TrainingAccessService;
import com.koval.trainingplannerbackend.training.model.CyclingTraining;
import com.koval.trainingplannerbackend.training.model.Training;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class WorkoutLibraryServiceTest {

    private final WorkoutLibraryProvider garmin = mock(WorkoutLibraryProvider.class);
    private final WorkoutLibraryProvider wahoo = mock(WorkoutLibraryProvider.class);
    private final WorkoutLibraryExportRepository exports = mock(WorkoutLibraryExportRepository.class);
    private final TrainingAccessService access = mock(TrainingAccessService.class);
    private final UserService users = mock(UserService.class);
    private final WorkoutLibraryService service =
            new WorkoutLibraryService(List.of(garmin, wahoo), exports, access, users);

    private final User athlete = new User();
    private final Training training = new CyclingTraining();

    @BeforeEach
    void setUp() {
        athlete.setId("a1");
        training.setId("t1");
        when(access.loadReadable("a1", "t1")).thenReturn(training);
        when(users.getUserById("a1")).thenReturn(athlete);
        when(garmin.providerId()).thenReturn("garmin");
        when(garmin.isConnected(athlete)).thenReturn(true);
        when(garmin.supports(training)).thenReturn(true);
        when(wahoo.providerId()).thenReturn("wahoo");
        when(wahoo.isConnected(athlete)).thenReturn(false);
        when(exports.findByAthleteIdAndTrainingIdAndProviderId("a1", "t1", "garmin")).thenReturn(Optional.empty());
    }

    @Test
    void targets_listsConnectedAppsOnly_withLastSend() {
        WorkoutLibraryExport sent = new WorkoutLibraryExport("a1", "t1", "garmin");
        sent.setSentAt(LocalDateTime.now());
        when(exports.findByAthleteIdAndTrainingId("a1", "t1")).thenReturn(List.of(sent));

        List<WorkoutLibraryTargetResponse> targets = service.targets("a1", "t1");

        assertEquals(1, targets.size());
        assertEquals("garmin", targets.getFirst().providerId());
        assertEquals(sent.getSentAt(), targets.getFirst().sentAt());
    }

    @Test
    void send_firstTime_createsAndRemembersTheRef() {
        when(garmin.save(athlete, training, null)).thenReturn("g-42");

        WorkoutLibraryTargetResponse response = service.send("a1", "t1", "garmin");

        ArgumentCaptor<WorkoutLibraryExport> saved = ArgumentCaptor.forClass(WorkoutLibraryExport.class);
        verify(exports).save(saved.capture());
        assertEquals("g-42", saved.getValue().getExternalRef());
        assertNotNull(response.sentAt());
    }

    @Test
    void send_again_passesThePreviousRefSoTheCopyIsUpdated() {
        WorkoutLibraryExport previous = new WorkoutLibraryExport("a1", "t1", "garmin");
        previous.setExternalRef("g-42");
        when(exports.findByAthleteIdAndTrainingIdAndProviderId("a1", "t1", "garmin"))
                .thenReturn(Optional.of(previous));
        when(garmin.save(athlete, training, "g-42")).thenReturn("g-42");

        service.send("a1", "t1", "garmin");

        verify(garmin).save(athlete, training, "g-42");
    }

    @Test
    void send_toDisconnectedApp_isRefused() {
        assertThrows(ValidationException.class, () -> service.send("a1", "t1", "wahoo"));
        verify(wahoo, never()).save(any(), any(), any());
    }

    @Test
    void send_unsupportedWorkout_isRefused() {
        when(garmin.supports(training)).thenReturn(false);
        assertThrows(ValidationException.class, () -> service.send("a1", "t1", "garmin"));
        verify(exports, never()).save(any());
    }

    @Test
    void send_unknownProvider_isNotFound() {
        assertThrows(ResourceNotFoundException.class, () -> service.send("a1", "t1", "polar"));
    }

    @Test
    void send_unreadableTraining_propagatesTheAccessError() {
        when(access.loadReadable("a1", "t1")).thenThrow(new ResourceNotFoundException("Training", "t1"));
        assertThrows(ResourceNotFoundException.class, () -> service.send("a1", "t1", "garmin"));
        verify(garmin, never()).save(any(), any(), any());
    }
}
