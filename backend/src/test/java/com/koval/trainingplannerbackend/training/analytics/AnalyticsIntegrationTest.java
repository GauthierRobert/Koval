package com.koval.trainingplannerbackend.training.analytics;

import com.fasterxml.jackson.databind.JsonNode;
import com.koval.trainingplannerbackend.BaseIntegrationTest;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.integration.strava.FitFileBuilder;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import com.koval.trainingplannerbackend.training.history.fit.FitFileStore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Cross-session analytics end to end: a ride stored with its FIT file is profiled in the
 * background, then read by the explorer and the intensity distribution; saved charts are scoped
 * to their owner.
 */
class AnalyticsIntegrationTest extends BaseIntegrationTest {

    private static final String ATHLETE = "geek-1";
    private static final String OTHER = "geek-2";
    private static final LocalDate TODAY = LocalDate.now();

    @Autowired private CompletedSessionRepository sessionRepository;
    @Autowired private FitFileStore fitFileStore;
    @Autowired private UserRepository userRepository;

    private String token;
    private String otherToken;

    @BeforeEach
    void setUp() throws Exception {
        token = loginAthlete(ATHLETE);
        otherToken = loginAthlete(OTHER);
        User user = userRepository.findById(ATHLETE).orElseThrow();
        user.setFtp(250);
        userRepository.save(user);
    }

    /** A ride of {@code seconds} at constant power and heart rate, stored with its FIT file. */
    private CompletedSession storeRide(String id, LocalDate day, int seconds, int watts, int bpm) {
        List<Integer> time = new ArrayList<>();
        List<Integer> power = new ArrayList<>();
        List<Integer> hr = new ArrayList<>();
        for (int i = 0; i < seconds; i++) {
            time.add(i);
            power.add(watts);
            hr.add(bpm);
        }
        Map<String, List<? extends Number>> streams = new HashMap<>();
        streams.put("time", time);
        streams.put("watts", power);
        streams.put("heartrate", hr);

        CompletedSession s = new CompletedSession();
        s.setId(id);
        s.setUserId(ATHLETE);
        s.setTitle(id);
        s.setSportType("CYCLING");
        s.setCompletedAt(day.atTime(7, 0));
        s.setTotalDurationSeconds(seconds);
        s.setAvgPower(watts);
        s.setTss(60.0);
        sessionRepository.save(s);
        fitFileStore.store(s, new FitFileBuilder().buildFromStreams(streams, "CYCLING", day.atTime(7, 0),
                seconds, seconds, watts, bpm, 90, 8));
        return sessionRepository.save(s);
    }

    private JsonNode getJson(String path, String bearerToken) throws Exception {
        String body = mockMvc.perform(get(path).header("Authorization", bearer(bearerToken)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body);
    }

    private JsonNode explorer() throws Exception {
        return getJson("/api/analytics/explorer/sessions?from=" + TODAY.minusDays(30) + "&to=" + TODAY, token);
    }

    private void awaitProfile(String sessionId) throws Exception {
        for (int i = 0; i < 50; i++) {
            if (sessionRepository.findById(sessionId).orElseThrow().getRideProfile() != null) return;
            Thread.sleep(100);
        }
        throw new AssertionError("ride profile was never stored for " + sessionId);
    }

    @Test
    void explorer_profilesRidesInTheBackgroundThenServesTheirMetrics() throws Exception {
        storeRide("ride-1", TODAY.minusDays(2), 2400, 200, 140);

        JsonNode first = explorer();
        assertEquals(1, first.get("sessions").size());
        assertEquals(60.0, first.get("sessions").get(0).get("metrics").get("tss").asDouble());

        awaitProfile("ride-1");
        JsonNode second = explorer();
        assertEquals(0, second.get("pendingRides").asInt());
        JsonNode metrics = second.get("sessions").get(0).get("metrics");
        assertEquals(480.0, metrics.get("workKj").asDouble(), 1);
        assertEquals(200.0 / 140, metrics.get("efficiencyFactor").asDouble(), 0.02);

        mockMvc.perform(get("/api/sessions/ride-1").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rideProfile").doesNotExist());
    }

    @Test
    void intensityDistribution_countsRideTimeAgainstFtp() throws Exception {
        storeRide("ride-z2", TODAY.minusDays(1), 2400, 200, 140); // 80 % of FTP 250 → Z2
        explorer(); // queues the profile
        awaitProfile("ride-z2");

        JsonNode d = getJson("/api/analytics/intensity-distribution?basis=POWER&from=" + TODAY.minusDays(14)
                + "&to=" + TODAY, token);

        assertEquals(75, d.get("lowerBoundPct").asInt());
        assertEquals(2400, d.get("total").get("z2Seconds").asLong(), 2);
        assertEquals(0, d.get("total").get("z3Seconds").asLong());
        assertNotNull(d.get("weeks").get(0).get("weekStart"));
    }

    @Test
    void savedCharts_areScopedToTheirOwner() throws Exception {
        String body = """
                {"name":"EF trend","chartType":"TREND","metric":"efficiencyFactor","sports":["CYCLING"],"rangeDays":365}
                """;
        String created = mockMvc.perform(post("/api/analytics/explorer/charts")
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String id = objectMapper.readTree(created).get("id").asText();

        assertEquals(1, getJson("/api/analytics/explorer/charts", token).size());
        assertEquals(0, getJson("/api/analytics/explorer/charts", otherToken).size());

        mockMvc.perform(delete("/api/analytics/explorer/charts/" + id).header("Authorization", bearer(otherToken)))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/analytics/explorer/charts/" + id).header("Authorization", bearer(token)))
                .andExpect(status().isNoContent());
    }

    @Test
    void savedCharts_rejectUnknownMetrics() throws Exception {
        mockMvc.perform(post("/api/analytics/explorer/charts")
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"x\",\"chartType\":\"TREND\",\"metric\":\"password\",\"rangeDays\":90}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void ranges_mustBeOrderedAndBounded() throws Exception {
        mockMvc.perform(get("/api/analytics/power/durability")
                        .param("from", TODAY.toString())
                        .param("to", TODAY.minusDays(1).toString())
                        .header("Authorization", bearer(token)))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/analytics/power/critical-power")
                        .param("from", TODAY.minusYears(5).toString())
                        .param("to", TODAY.toString())
                        .header("Authorization", bearer(token)))
                .andExpect(status().isBadRequest());
    }
}
