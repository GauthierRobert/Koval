package com.koval.trainingplannerbackend;

import com.koval.trainingplannerbackend.club.session.ClubTrainingSession;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import static org.hamcrest.Matchers.closeTo;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Club member pagination, bounded session lists and sign-up vs real attendance in club stats. */
class ClubStatsAndPaginationIntegrationTest extends BaseIntegrationTest {

    private String ownerToken;

    @BeforeEach
    void setup() throws Exception {
        ownerToken = loginCoach("owner1");
    }

    @Test
    @DisplayName("Members are listed page by page, oldest membership first")
    void members_paginated() throws Exception {
        String clubId = createClub();
        for (String id : List.of("m1", "m2")) {
            mockMvc.perform(post("/api/clubs/" + clubId + "/join")
                            .header("Authorization", bearer(loginAthlete(id))))
                    .andExpect(status().isOk());
        }

        mockMvc.perform(get("/api/clubs/" + clubId + "/members")
                        .header("Authorization", bearer(ownerToken))
                        .param("page", "0").param("size", "2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].userId").value("owner1"));

        mockMvc.perform(get("/api/clubs/" + clubId + "/members")
                        .header("Authorization", bearer(ownerToken))
                        .param("page", "1").param("size", "2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)));

        // Default page holds everyone in a small club.
        mockMvc.perform(get("/api/clubs/" + clubId + "/members")
                        .header("Authorization", bearer(ownerToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(3)));
    }

    @Test
    @DisplayName("Session list without a range is limited to the default window; huge ranges are rejected")
    void sessions_boundedWindow() throws Exception {
        String clubId = createClub();
        insertClubSession(clubId, "recent", LocalDateTime.now().minusDays(3), List.of());
        insertClubSession(clubId, "ancient", LocalDateTime.now().minusYears(2), List.of());

        mockMvc.perform(get("/api/clubs/" + clubId + "/sessions")
                        .header("Authorization", bearer(ownerToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].title").value("recent"));

        LocalDateTime from = LocalDate.now().minusDays(500).atStartOfDay();
        mockMvc.perform(get("/api/clubs/" + clubId + "/sessions")
                        .header("Authorization", bearer(ownerToken))
                        .param("from", from.toString())
                        .param("to", LocalDate.now().atStartOfDay().toString()))
                .andExpect(status().isBadRequest());

        // A single bound is accepted (the other side is filled up to the cap).
        mockMvc.perform(get("/api/clubs/" + clubId + "/sessions")
                        .header("Authorization", bearer(ownerToken))
                        .param("from", LocalDate.now().minusDays(10).atStartOfDay().toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)));
    }

    @Test
    @DisplayName("Extended stats separate sign-ups from members who actually rode the session")
    void extendedStats_attendedVsSignedUp() throws Exception {
        String clubId = createClub();
        for (String id : List.of("m1", "m2")) {
            mockMvc.perform(post("/api/clubs/" + clubId + "/join")
                            .header("Authorization", bearer(loginAthlete(id))))
                    .andExpect(status().isOk());
        }
        LocalDateTime start = LocalDate.now().minusDays(2).atTime(10, 0);
        insertClubSession(clubId, "Group ride", start, List.of("m1", "m2"));
        insertCompleted("m1", "CYCLING", start.plusMinutes(95));   // attended
        insertCompleted("m2", "RUNNING", start.plusMinutes(95));   // other sport: signed up only

        mockMvc.perform(get("/api/clubs/" + clubId + "/stats/extended")
                        .header("Authorization", bearer(ownerToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.memberCount").value(3))
                .andExpect(jsonPath("$.totalSignUps").value(2))
                .andExpect(jsonPath("$.totalAttended").value(1))
                .andExpect(jsonPath("$.showUpRate").value(closeTo(0.5, 0.001)))
                .andExpect(jsonPath("$.signUpRate").value(closeTo(0.667, 0.001)))
                .andExpect(jsonPath("$.attendanceRate").value(closeTo(0.333, 0.001)))
                .andExpect(jsonPath("$.weeklyTrends", hasSize(4)));
    }

    @Test
    @DisplayName("Weekly stats read block distances through the light session projection")
    void weeklyStats_projectionReadsBlockDistances() throws Exception {
        String clubId = createClub();
        CompletedSession c = new CompletedSession();
        c.setUserId("owner1");
        c.setSportType("CYCLING");
        c.setCompletedAt(LocalDateTime.now().minusSeconds(30));
        c.setTotalDurationSeconds(3600);
        c.setBlockSummaries(List.of(
                new CompletedSession.BlockSummary("WU", "WARMUP", 600, 50, 150, 85, 120, 5000.0),
                new CompletedSession.BlockSummary("Main", "STEADY", 3000, 75, 220, 90, 150, 25000.0)));
        mongoTemplate.save(c);

        mockMvc.perform(get("/api/clubs/" + clubId + "/stats/weekly")
                        .header("Authorization", bearer(ownerToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalBikeKm").value(closeTo(30.0, 0.001)));
    }

    @Test
    @DisplayName("Stats are refused to non-members")
    void extendedStats_nonMember_forbidden() throws Exception {
        String clubId = createClub();
        mockMvc.perform(get("/api/clubs/" + clubId + "/stats/extended")
                        .header("Authorization", bearer(loginAthlete("outsider"))))
                .andExpect(status().isForbidden());
    }

    private String createClub() throws Exception {
        MvcResult result = mockMvc.perform(post("/api/clubs")
                        .header("Authorization", bearer(ownerToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name": "Stats Club", "description": "d", "location": "x", "visibility": "PUBLIC"}
                                """))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).get("id").asText();
    }

    private void insertClubSession(String clubId, String title, LocalDateTime at, List<String> participants) {
        ClubTrainingSession s = new ClubTrainingSession();
        s.setClubId(clubId);
        s.setTitle(title);
        s.setSport("CYCLING");
        s.setScheduledAt(at);
        s.setDurationMinutes(90);
        s.setCreatedBy("owner1");
        s.setParticipantIds(new ArrayList<>(participants));
        mongoTemplate.save(s);
    }

    private void insertCompleted(String userId, String sport, LocalDateTime at) {
        CompletedSession c = new CompletedSession();
        c.setUserId(userId);
        c.setSportType(sport);
        c.setCompletedAt(at);
        c.setTotalDurationSeconds(3600);
        c.setTss(60.0);
        mongoTemplate.save(c);
    }
}
