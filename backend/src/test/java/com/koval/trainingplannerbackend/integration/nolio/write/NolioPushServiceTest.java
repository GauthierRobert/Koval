package com.koval.trainingplannerbackend.integration.nolio.write;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.integration.nolio.NolioSportCatalog;
import com.koval.trainingplannerbackend.training.TrainingRepository;
import com.koval.trainingplannerbackend.training.model.CyclingTraining;
import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.model.Training;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class NolioPushServiceTest {

    private final NolioApiClient api = mock(NolioApiClient.class);
    private final NolioSportCatalog catalog = mock(NolioSportCatalog.class);
    private final TrainingRepository trainings = mock(TrainingRepository.class);
    private final UserService users = mock(UserService.class);
    private final NolioPushService service =
            new NolioPushService(api, new NolioWorkoutMapper(), catalog, trainings, users);

    private final User user = new User();
    private final Training training = new CyclingTraining();

    @BeforeEach
    void setUp() {
        user.setId("u1");
        user.setNolioAccessToken("token");
        user.setNolioApiVersion(NolioOAuthService.API_VERSION);
        training.setId("t1");
        training.setCreatedBy("u1");
        training.setTitle("SS");
        training.setSportType(SportType.CYCLING);
        when(users.getUserById("u1")).thenReturn(user);
        when(trainings.findById("t1")).thenReturn(Optional.of(training));
        when(trainings.save(any())).thenAnswer(i -> i.getArgument(0));
        when(catalog.toNolioSportId(user, SportType.CYCLING)).thenReturn("spt_road");
    }

    @Test
    void firstPush_createsAndStoresPlannedId() throws Exception {
        when(api.createPlannedTraining(eq(user), anyMap()))
                .thenReturn(new ObjectMapper().readTree("{\"id\":\"ptrn_1\"}"));

        Training result = service.push("u1", "t1");

        assertEquals("ptrn_1", result.getNolioWorkoutId());
        assertEquals("ptrn_1", result.getNolioRemoteId());
        assertEquals(NolioSyncStatus.SYNCED, result.getNolioSyncStatus());
    }

    @Test
    void laterPush_patchesStoredId() {
        training.setNolioWorkoutId("ptrn_1");

        service.push("u1", "t1");

        verify(api).updatePlannedTraining(eq(user), eq("ptrn_1"), anyMap());
        verify(api, never()).createPlannedTraining(any(), anyMap());
    }

    @Test
    void workoutDeletedInNolio_isRecreated() throws Exception {
        training.setNolioWorkoutId("ptrn_1");
        when(api.updatePlannedTraining(eq(user), eq("ptrn_1"), anyMap()))
                .thenThrow(new NolioApiClient.NolioApiException("gone", 404, "not_found"));
        when(api.createPlannedTraining(eq(user), anyMap()))
                .thenReturn(new ObjectMapper().readTree("{\"id\":\"ptrn_2\"}"));

        assertEquals("ptrn_2", service.push("u1", "t1").getNolioWorkoutId());
    }

    @Test
    void legacyV1Connection_mustReconnect() {
        user.setNolioApiVersion(null);

        assertThrows(ValidationException.class, () -> service.push("u1", "t1"));
        verify(api, never()).createPlannedTraining(any(), anyMap());
    }

    @Test
    void failure_isRecordedOnTraining() {
        when(api.createPlannedTraining(eq(user), anyMap()))
                .thenThrow(new NolioApiClient.NolioApiException("Nolio API POST failed: 403 missing_scope", 403, "missing_scope"));

        assertThrows(NolioApiClient.NolioApiException.class, () -> service.push("u1", "t1"));
        assertEquals(NolioSyncStatus.FAILED, training.getNolioSyncStatus());
    }
}
