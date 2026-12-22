package com.koval.trainingplannerbackend;

import com.koval.trainingplannerbackend.coach.ScheduleStatus;
import com.koval.trainingplannerbackend.coach.ScheduledWorkout;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutRepository;
import com.koval.trainingplannerbackend.integration.sync.events.WorkoutSyncUpdatedEvent;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.test.web.servlet.ResultActions;
import com.fasterxml.jackson.databind.JsonNode;

import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** {@code POST /api/schedule/{id}/unskip}: who may take back a skip, and what the workout becomes. */
@RecordApplicationEvents
class UnskipWorkoutIntegrationTest extends BaseIntegrationTest {

    private static final LocalDate TOMORROW = LocalDate.now().plusDays(1);

    @Autowired private ScheduledWorkoutRepository repository;
    @Autowired private ApplicationEvents events;

    private String athleteToken;
    private String coachToken;

    @BeforeEach
    void setup() throws Exception {
        super.cleanDatabase();
        athleteToken = loginAthlete("uathlete");
        coachToken = loginCoach("ucoach");
    }

    @Test
    void unskip_givenOwnSkippedWorkout_plansItAgainAndRefreshesItsCopies() throws Exception {
        ScheduledWorkout workout = save(TOMORROW, ScheduleStatus.PENDING);
        mockMvc.perform(post("/api/schedule/" + workout.getId() + "/skip")
                        .header("Authorization", bearer(athleteToken)))
                .andExpect(jsonPath("$.status").value("SKIPPED"));

        unskip(athleteToken, workout.getId())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(workout.getId()))
                .andExpect(jsonPath("$.status").value("PENDING"));

        assertEquals(ScheduleStatus.PENDING, statusOf(workout));
        assertEquals(1, events.stream(WorkoutSyncUpdatedEvent.class)
                .filter(e -> e.sourceId().equals(workout.getId())).count());
    }

    @Test
    void unskip_givenOverdueWorkout_marksItMissed() throws Exception {
        ScheduledWorkout overdue = save(LocalDate.now().minusDays(4), ScheduleStatus.SKIPPED);

        unskip(athleteToken, overdue.getId())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("MISSED"));

        assertEquals(0, events.stream(WorkoutSyncUpdatedEvent.class).count());
    }

    @Test
    void unskip_givenCoachOfTheAthlete_isAllowed() throws Exception {
        ScheduledWorkout workout = save(TOMORROW, ScheduleStatus.SKIPPED);
        unskip(coachToken, workout.getId()).andExpect(status().isForbidden());

        coachTheAthlete();

        unskip(coachToken, workout.getId())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PENDING"));
    }

    @Test
    void unskip_givenSomeoneElsesWorkout_isForbiddenAndChangesNothing() throws Exception {
        ScheduledWorkout workout = save(TOMORROW, ScheduleStatus.SKIPPED);

        unskip(loginAthlete("ustranger"), workout.getId()).andExpect(status().isForbidden());

        assertEquals(ScheduleStatus.SKIPPED, statusOf(workout));
    }

    @ParameterizedTest
    @EnumSource(value = ScheduleStatus.class, mode = EnumSource.Mode.EXCLUDE, names = "SKIPPED")
    void unskip_givenWorkoutThatIsNotSkipped_isRefused(ScheduleStatus other) throws Exception {
        ScheduledWorkout workout = save(TOMORROW, other);

        unskip(athleteToken, workout.getId()).andExpect(status().isBadRequest());

        assertEquals(other, statusOf(workout));
    }

    @Test
    void unskip_givenUnknownWorkout_isNotFound() throws Exception {
        unskip(athleteToken, "000000000000000000000000").andExpect(status().isNotFound());
    }

    private ResultActions unskip(String token, String id) throws Exception {
        return mockMvc.perform(post("/api/schedule/" + id + "/unskip").header("Authorization", bearer(token)));
    }

    /** The athlete joins one of the coach's groups. */
    private void coachTheAthlete() throws Exception {
        String group = created("/api/groups", "{\"name\": \"Squad\", \"maxAthletes\": 10}").get("id").asText();
        String code = created("/api/coach/invite-codes", "{\"groups\": [\"" + group + "\"], \"maxUses\": 5}")
                .get("code").asText();
        mockMvc.perform(post("/api/coach/redeem-invite")
                        .header("Authorization", bearer(athleteToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\": \"" + code + "\"}"))
                .andExpect(status().isOk());
    }

    private JsonNode created(String url, String body) throws Exception {
        return objectMapper.readTree(mockMvc.perform(post(url)
                        .header("Authorization", bearer(coachToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andReturn().getResponse().getContentAsString());
    }

    private ScheduledWorkout save(LocalDate date, ScheduleStatus status) {
        ScheduledWorkout workout = new ScheduledWorkout();
        workout.setAthleteId("uathlete");
        workout.setTrainingId("t-1");
        workout.setScheduledDate(date);
        workout.setStatus(status);
        return repository.save(workout);
    }

    private ScheduleStatus statusOf(ScheduledWorkout workout) {
        return repository.findById(workout.getId()).orElseThrow().getStatus();
    }
}
