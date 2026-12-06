package com.koval.trainingplannerbackend.goal;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import com.koval.trainingplannerbackend.race.Race;
import com.koval.trainingplannerbackend.race.RaceRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.time.LocalDate;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Goal target dates (goals without a race) and race-link validation. */
class RaceGoalDateAndLinkIntegrationTest extends BaseIntegrationTest {

    @Autowired
    private RaceRepository raceRepository;

    private String athleteToken;

    @BeforeEach
    void setup() throws Exception {
        athleteToken = loginAthlete("goal-athlete");
    }

    private Race seedRace(String title, LocalDate date) {
        Race race = new Race();
        race.setTitle(title);
        race.setSport("RUNNING");
        race.setScheduledDate(date.toString());
        return raceRepository.save(race);
    }

    private String createGoal(String json) throws Exception {
        String body = mockMvc.perform(post("/api/goals")
                        .header("Authorization", bearer(athleteToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body).get("id").asText();
    }

    @Test
    @DisplayName("A goal without a race uses its own target date, and the list is sorted by effective date")
    void targetDateIsUsedAndSorted() throws Exception {
        LocalDate soon = LocalDate.now().plusDays(20);
        LocalDate later = LocalDate.now().plusDays(90);
        Race race = seedRace("Later marathon", later);

        createGoal("""
                {"title": "Undated", "sport": "RUNNING", "priority": "C"}
                """);
        createGoal("""
                {"title": "Race goal", "sport": "RUNNING", "priority": "A", "raceId": "%s"}
                """.formatted(race.getId()));
        createGoal("""
                {"title": "Own date", "sport": "RUNNING", "priority": "B", "targetDate": "%s"}
                """.formatted(soon));

        mockMvc.perform(get("/api/goals").header("Authorization", bearer(athleteToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(3)))
                .andExpect(jsonPath("$[0].title").value("Own date"))
                .andExpect(jsonPath("$[0].date").value(soon.toString()))
                .andExpect(jsonPath("$[0].targetDate").value(soon.toString()))
                .andExpect(jsonPath("$[1].title").value("Race goal"))
                .andExpect(jsonPath("$[1].date").value(later.toString()))
                .andExpect(jsonPath("$[2].title").value("Undated"))
                .andExpect(jsonPath("$[2].date", nullValue()));
    }

    @Test
    @DisplayName("Creating a goal for an unknown race is a 404")
    void createWithUnknownRace() throws Exception {
        mockMvc.perform(post("/api/goals")
                        .header("Authorization", bearer(athleteToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title": "Ghost", "sport": "RUNNING", "priority": "A", "raceId": "missing-race"}
                                """))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("Linking validates that the race exists and is not already another goal")
    void linkToRaceValidates() throws Exception {
        Race race = seedRace("City 10k", LocalDate.now().plusDays(30));
        createGoal("""
                {"title": "First", "sport": "RUNNING", "priority": "A", "raceId": "%s"}
                """.formatted(race.getId()));
        String second = createGoal("""
                {"title": "Second", "sport": "RUNNING", "priority": "B"}
                """);

        mockMvc.perform(post("/api/goals/" + second + "/link-race/missing-race")
                        .header("Authorization", bearer(athleteToken)))
                .andExpect(status().isNotFound());

        mockMvc.perform(post("/api/goals/" + second + "/link-race/" + race.getId())
                        .header("Authorization", bearer(athleteToken)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("DUPLICATE_RACE_GOAL"));

        Race other = seedRace("Half marathon", LocalDate.now().plusDays(60));
        mockMvc.perform(post("/api/goals/" + second + "/link-race/" + other.getId())
                        .header("Authorization", bearer(athleteToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.raceId").value(other.getId()))
                .andExpect(jsonPath("$.date").value(other.getScheduledDate()));
    }

    @Test
    @DisplayName("Updating a goal onto a race another goal holds is rejected; keeping its own race is fine")
    void updateDuplicateCheck() throws Exception {
        Race race = seedRace("Trail", LocalDate.now().plusDays(40));
        String first = createGoal("""
                {"title": "First", "sport": "RUNNING", "priority": "A", "raceId": "%s"}
                """.formatted(race.getId()));
        String second = createGoal("""
                {"title": "Second", "sport": "RUNNING", "priority": "B"}
                """);

        mockMvc.perform(put("/api/goals/" + second)
                        .header("Authorization", bearer(athleteToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title": "Second", "sport": "RUNNING", "priority": "B", "raceId": "%s"}
                                """.formatted(race.getId())))
                .andExpect(status().isBadRequest());

        mockMvc.perform(put("/api/goals/" + first)
                        .header("Authorization", bearer(athleteToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title": "First renamed", "sport": "RUNNING", "priority": "A", "raceId": "%s"}
                                """.formatted(race.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("First renamed"));
    }
}
