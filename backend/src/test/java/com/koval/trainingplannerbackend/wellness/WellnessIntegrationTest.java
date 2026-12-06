package com.koval.trainingplannerbackend.wellness;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.time.LocalDate;
import java.time.ZoneOffset;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class WellnessIntegrationTest extends BaseIntegrationTest {

    private static final LocalDate TODAY = LocalDate.now(ZoneOffset.UTC);

    private String athleteToken;
    private String otherAthleteToken;
    private String coachToken;

    @BeforeEach
    void setup() throws Exception {
        athleteToken = loginAthlete("well-athlete");
        otherAthleteToken = loginAthlete("well-other");
        coachToken = loginCoach("well-coach");
    }

    private void putEntry(String token, LocalDate date, String json) throws Exception {
        mockMvc.perform(put("/api/wellness/" + date)
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json))
                .andExpect(status().isOk());
    }

    @Test
    void upsertListAndDelete_givenOwnEntries_roundTrips() throws Exception {
        putEntry(athleteToken, TODAY, """
                {"hrvRmssd": 62.5, "restingHr": 48, "sleepHours": 7.5, "sleepQuality": 4,
                 "fatigue": 2, "soreness": 2, "stress": 3, "mood": 4, "notes": "Good night"}
                """);
        // Same day again replaces the entry instead of creating a second one
        putEntry(athleteToken, TODAY, """
                {"hrvRmssd": 55.0, "restingHr": 50}
                """);

        mockMvc.perform(get("/api/wellness").header("Authorization", bearer(athleteToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].date").value(TODAY.toString()))
                .andExpect(jsonPath("$[0].hrvRmssd").value(55.0))
                .andExpect(jsonPath("$[0].restingHr").value(50));

        mockMvc.perform(delete("/api/wellness/" + TODAY).header("Authorization", bearer(athleteToken)))
                .andExpect(status().isNoContent());
        mockMvc.perform(delete("/api/wellness/" + TODAY).header("Authorization", bearer(athleteToken)))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/wellness").header("Authorization", bearer(athleteToken)))
                .andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void trend_givenBaselineWeekAndLowHrvToday_reportsDeviation() throws Exception {
        for (int d = 7; d >= 1; d--) {
            putEntry(athleteToken, TODAY.minusDays(d), """
                    {"hrvRmssd": 60, "restingHr": 50}
                    """);
        }
        putEntry(athleteToken, TODAY, """
                {"hrvRmssd": 54, "restingHr": 50}
                """);

        mockMvc.perform(get("/api/wellness/trend").header("Authorization", bearer(athleteToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.latest.date").value(TODAY.toString()))
                .andExpect(jsonPath("$.hrvBaseline").value(60.0))
                .andExpect(jsonPath("$.hrvDeviationPct").value(-10.0))
                .andExpect(jsonPath("$.signal").value("CAUTION"))
                .andExpect(jsonPath("$.entries", hasSize(8)));
    }

    @Test
    void upsert_givenOutOfRangeValues_returns400() throws Exception {
        mockMvc.perform(put("/api/wellness/" + TODAY)
                        .header("Authorization", bearer(athleteToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fatigue": 6, "restingHr": 300}
                                """))
                .andExpect(status().isBadRequest());
    }

    @Test
    void upsert_givenFutureDate_returns400() throws Exception {
        mockMvc.perform(put("/api/wellness/" + TODAY.plusDays(5))
                        .header("Authorization", bearer(athleteToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"mood\": 3}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void list_givenRangeOver400Days_returns400() throws Exception {
        mockMvc.perform(get("/api/wellness")
                        .param("from", TODAY.minusDays(400).toString())
                        .param("to", TODAY.toString())
                        .header("Authorization", bearer(athleteToken)))
                .andExpect(status().isBadRequest());
    }

    @Test
    void athleteRead_givenCoachOfAthlete_returnsEntries() throws Exception {
        linkCoachAndAthlete();
        putEntry(athleteToken, TODAY, """
                {"hrvRmssd": 70, "sleepHours": 8}
                """);

        mockMvc.perform(get("/api/wellness/athletes/well-athlete").header("Authorization", bearer(coachToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].hrvRmssd").value(70.0));
        mockMvc.perform(get("/api/wellness/athletes/well-athlete/trend").header("Authorization", bearer(coachToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.latest.sleepHours").value(8.0));
    }

    @Test
    void athleteRead_givenCoachNotLinked_returns403() throws Exception {
        putEntry(athleteToken, TODAY, "{\"mood\": 3}");

        mockMvc.perform(get("/api/wellness/athletes/well-athlete").header("Authorization", bearer(coachToken)))
                .andExpect(status().isForbidden());
    }

    @Test
    void athleteRead_givenAnotherAthlete_returns403() throws Exception {
        putEntry(athleteToken, TODAY, "{\"mood\": 3}");

        mockMvc.perform(get("/api/wellness/athletes/well-athlete").header("Authorization", bearer(otherAthleteToken)))
                .andExpect(status().isForbidden());
        // Each athlete only sees their own log
        mockMvc.perform(get("/api/wellness").header("Authorization", bearer(otherAthleteToken)))
                .andExpect(jsonPath("$", hasSize(0)));
    }

    private void linkCoachAndAthlete() throws Exception {
        MvcResult group = mockMvc.perform(post("/api/groups")
                        .header("Authorization", bearer(coachToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\": \"Wellness squad\", \"maxAthletes\": 10}"))
                .andReturn();
        String groupId = objectMapper.readTree(group.getResponse().getContentAsString()).get("id").asText();
        MvcResult invite = mockMvc.perform(post("/api/coach/invite-codes")
                        .header("Authorization", bearer(coachToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"groups\": [\"%s\"], \"maxUses\": 5}".formatted(groupId)))
                .andExpect(status().isOk())
                .andReturn();
        String code = objectMapper.readTree(invite.getResponse().getContentAsString()).get("code").asText();
        mockMvc.perform(post("/api/coach/redeem-invite")
                        .header("Authorization", bearer(athleteToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\": \"%s\"}".formatted(code)))
                .andExpect(status().isOk());
    }
}
