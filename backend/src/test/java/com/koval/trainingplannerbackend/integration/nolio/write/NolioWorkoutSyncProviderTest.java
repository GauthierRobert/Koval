package com.koval.trainingplannerbackend.integration.nolio.write;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.integration.nolio.NolioSportCatalog;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncPayload;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncSourceType;
import com.koval.trainingplannerbackend.training.TrainingRepository;
import com.koval.trainingplannerbackend.training.model.CyclingTraining;
import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.model.Training;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.LocalDate;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Calendar auto-sync: scheduled workouts land in Nolio on their own date. */
class NolioWorkoutSyncProviderTest {

    private final NolioApiClient api = mock(NolioApiClient.class);
    private final NolioSportCatalog catalog = mock(NolioSportCatalog.class);
    private final NolioPushService pushService = new NolioPushService(api, new NolioWorkoutMapper(), catalog,
            mock(TrainingRepository.class), mock(UserService.class));
    private final NolioWorkoutSyncProvider provider = new NolioWorkoutSyncProvider(pushService);

    private final User athlete = new User();
    private final Training training = new CyclingTraining();
    private final LocalDate date = LocalDate.of(2026, 12, 12);

    @BeforeEach
    void setUp() {
        athlete.setId("a1");
        athlete.setNolioAccessToken("token");
        athlete.setNolioApiVersion(NolioOAuthService.API_VERSION);
        athlete.setNolioAutoSyncWorkouts(true);
        training.setTitle("Library title");
        training.setSportType(SportType.CYCLING);
        when(catalog.toNolioSportId(athlete, SportType.CYCLING)).thenReturn("spt_road");
    }

    private WorkoutSyncPayload payload(Training t) {
        return new WorkoutSyncPayload("a1", WorkoutSyncSourceType.SCHEDULED_WORKOUT, "sw1", t, date,
                "Club ride", "Meet at 8:00");
    }

    @Test
    void isEnabled_requiresTheSwitchAndAV2Connection() {
        assertTrue(provider.isEnabled(athlete));
        athlete.setNolioAutoSyncWorkouts(false);
        assertFalse(provider.isEnabled(athlete));
        athlete.setNolioAutoSyncWorkouts(true);
        athlete.setNolioApiVersion(null);
        assertFalse(provider.isEnabled(athlete));
    }

    @SuppressWarnings("unchecked")
    @Test
    void push_createsOnTheScheduledDateWithSessionTitleAndNotes() throws Exception {
        when(api.createPlannedTraining(eq(athlete), anyMap()))
                .thenReturn(new ObjectMapper().readTree("{\"id\":\"ptrn_9\"}"));

        assertEquals(Optional.of("ptrn_9"), provider.push(athlete, payload(training)));

        ArgumentCaptor<Map<String, Object>> body = ArgumentCaptor.forClass(Map.class);
        verify(api).createPlannedTraining(eq(athlete), body.capture());
        assertEquals("2026-12-12", body.getValue().get("date_start"));
        assertEquals("Club ride", body.getValue().get("name"));
        assertEquals("Meet at 8:00", body.getValue().get("description"));
    }

    @Test
    void update_patchesTheStoredId() {
        assertEquals(Optional.of("ptrn_1"), provider.update(athlete, payload(training), "ptrn_1"));

        verify(api).updatePlannedTraining(eq(athlete), eq("ptrn_1"), anyMap());
        verify(api, never()).createPlannedTraining(any(), anyMap());
    }

    @Test
    void workoutImportedFromNolio_isNotPushedBack() {
        training.setNolioRemoteId("ptrn_native");

        assertFalse(provider.handles(payload(training)));
    }

    @Test
    void workoutPushedManually_stillGoesOnTheCalendar() {
        training.setNolioRemoteId("ptrn_lib");
        training.setNolioWorkoutId("ptrn_lib");

        assertTrue(provider.handles(payload(training)));
    }
}
