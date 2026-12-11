package com.koval.trainingplannerbackend.integration.garmin;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.config.exceptions.ExternalServiceException;
import com.koval.trainingplannerbackend.training.model.CyclingTraining;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class GarminTrainingTargetServiceTest {

    private static final LocalDate DAY = LocalDate.of(2026, 12, 15);

    private final GarminApiClient api = mock(GarminApiClient.class);
    private final GarminOAuthService oauth = mock(GarminOAuthService.class);
    private final GarminTrainingTargetService service = new GarminTrainingTargetService(api, oauth);
    private final User athlete = new User();
    private final CyclingTraining training = new CyclingTraining();

    @BeforeEach
    void setUp() {
        athlete.setGarminUserId("g1");
        athlete.setGarminRefreshToken("refresh");
        when(oauth.ensureValidToken(athlete)).thenReturn("tok");
        training.setTitle("Threshold");
    }

    @Test
    void push_keepsWorkoutScheduleAndDateInTheRef() {
        when(api.createWorkout(eq("tok"), any())).thenReturn(Optional.of("w1"));
        when(api.scheduleWorkout("tok", "w1", DAY)).thenReturn(Optional.of("s1"));

        assertEquals("w1|s1|2026-12-15", service.pushTraining(athlete, training, DAY).orElseThrow());
    }

    @Test
    void push_whenSchedulingFails_removesTheWorkoutItJustCreated() {
        when(api.createWorkout(eq("tok"), any())).thenReturn(Optional.of("w1"));
        when(api.scheduleWorkout("tok", "w1", DAY)).thenThrow(new ExternalServiceException("Garmin", "500"));

        assertThrows(ExternalServiceException.class, () -> service.pushTraining(athlete, training, DAY));
        verify(api).deleteWorkout("tok", "w1");
    }

    @Test
    void update_sameDate_replacesTheContentWithoutTouchingTheCalendar() {
        when(api.updateWorkout(eq("tok"), eq("w1"), any())).thenReturn(true);

        assertEquals("w1|s1|2026-12-15",
                service.updateTraining(athlete, training, DAY, "w1|s1|2026-12-15").orElseThrow());
        verify(api, never()).unscheduleWorkout(anyString(), anyString());
        verify(api, never()).scheduleWorkout(anyString(), anyString(), any());
        verify(api, never()).createWorkout(anyString(), any());
    }

    @Test
    void update_newDate_movesTheCalendarEntry() {
        when(api.updateWorkout(eq("tok"), eq("w1"), any())).thenReturn(true);
        when(api.scheduleWorkout("tok", "w1", DAY.plusDays(1))).thenReturn(Optional.of("s2"));

        assertEquals("w1|s2|2026-12-16",
                service.updateTraining(athlete, training, DAY.plusDays(1), "w1|s1|2026-12-15").orElseThrow());
        verify(api).unscheduleWorkout("tok", "s1");
    }

    @Test
    void update_unknownScheduleId_neverAddsASecondCalendarEntry() {
        when(api.updateWorkout(eq("tok"), eq("w1"), any())).thenReturn(true);

        service.updateTraining(athlete, training, DAY, "w1|");

        verify(api, never()).scheduleWorkout(anyString(), anyString(), any());
    }

    @Test
    void update_legacyRefWithScheduleId_isRescheduledOnceAndGetsADate() {
        when(api.updateWorkout(eq("tok"), eq("w1"), any())).thenReturn(true);
        when(api.scheduleWorkout("tok", "w1", DAY)).thenReturn(Optional.of("s2"));

        assertEquals("w1|s2|2026-12-15", service.updateTraining(athlete, training, DAY, "w1|s1").orElseThrow());
        verify(api).unscheduleWorkout("tok", "s1");
    }

    @Test
    void fingerprint_changesWithTheContentAndTheDate() {
        String base = service.fingerprint(training, DAY);
        assertEquals(base, service.fingerprint(training, DAY));
        assertNotEquals(base, service.fingerprint(training, DAY.plusDays(1)));
        training.setTitle("VO2max");
        assertNotEquals(base, service.fingerprint(training, DAY));
    }

    @Test
    void scheduleId_isReadFromABareNumberOrAnObject() {
        GarminApiClient client = new GarminApiClient();
        assertEquals(Optional.of("42"), client.parseId("42", "workoutScheduleId"));
        assertEquals(Optional.of("42"), client.parseId("{\"workoutScheduleId\":42}", "workoutScheduleId"));
        assertEquals(Optional.empty(), client.parseId("", "workoutScheduleId"));
    }
}
