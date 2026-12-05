package com.koval.trainingplannerbackend.training.running;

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
import org.springframework.test.web.servlet.MvcResult;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Running analytics end to end: runs stored with FIT files, profiled on first request, then the
 * pace profile, aerobic trend and threshold-pace endpoints.
 */
class RunningAnalyticsIntegrationTest extends BaseIntegrationTest {

    private static final String ATHLETE = "runner-1";
    private static final LocalDate TODAY = LocalDate.now();

    @Autowired private CompletedSessionRepository sessionRepository;
    @Autowired private FitFileStore fitFileStore;
    @Autowired private UserRepository userRepository;

    private String token;

    @BeforeEach
    void setUp() throws Exception {
        token = loginAthlete(ATHLETE);
    }

    /** Segments of (seconds, m/s, bpm) recorded once per second. */
    private void storeRun(String id, LocalDate day, double[][] segments) {
        List<Integer> time = new ArrayList<>();
        List<Double> distance = new ArrayList<>();
        List<Double> speed = new ArrayList<>();
        List<Integer> hr = new ArrayList<>();
        List<Double> altitude = new ArrayList<>();
        int t = 0;
        double d = 0;
        for (double[] seg : segments) {
            for (int i = 0; i < seg[0]; i++) {
                time.add(t++);
                d += seg[1];
                distance.add(d);
                speed.add(seg[1]);
                hr.add((int) seg[2]);
                altitude.add(50.0);
            }
        }
        Map<String, List<? extends Number>> streams = new HashMap<>();
        streams.put("time", time);
        streams.put("distance", distance);
        streams.put("velocity_smooth", speed);
        streams.put("heartrate", hr);
        streams.put("altitude", altitude);

        CompletedSession s = new CompletedSession();
        s.setId(id);
        s.setUserId(ATHLETE);
        s.setTitle(id);
        s.setSportType("RUNNING");
        s.setCompletedAt(day.atTime(7, 0));
        s.setTotalDurationSeconds(t);
        s.setTotalDistance(d);
        sessionRepository.save(s);
        fitFileStore.store(s, new FitFileBuilder().buildFromStreams(streams, "RUNNING", day.atTime(7, 0),
                t, t, 0, 150, 170, d / t));
        sessionRepository.save(s);
    }

    /** Hard efforts on the critical speed curve v(t) = 4.0 + 200 / t, each inside an easy run. */
    private void storeHardEfforts() {
        int[] efforts = {180, 300, 600, 1200};
        for (int i = 0; i < efforts.length; i++) {
            int t = efforts[i];
            storeRun("hard-" + t, TODAY.minusDays(3 + i * 4), new double[][]{
                    {600, 3.0, 140}, {t, 4.0 + 200.0 / t, 178}, {600, 2.8, 150}});
        }
    }

    /** One easy 45 min run a week, heart rate falling from 146 to 136 at the same pace. */
    private void storeImprovingEasyRuns() {
        for (int w = 0; w < 6; w++) {
            storeRun("easy-" + w, TODAY.minusWeeks(6 - w), new double[][]{{2700, 3.0, 146 - 2 * w}});
        }
    }

    private JsonNode getJson(String path) throws Exception {
        MvcResult result = mockMvc.perform(get(path).header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    @Test
    void paceProfile_givenHardEfforts_fitsCriticalSpeedAndPredictsRaces() throws Exception {
        storeHardEfforts();

        JsonNode body = getJson("/api/sessions/running/pace-profile?from=" + TODAY.minusWeeks(6) + "&to=" + TODAY);

        assertEquals(4, body.get("runCount").asInt());
        assertTrue(body.get("period").size() >= 8, "best efforts per duration");
        JsonNode cs = body.get("criticalSpeed");
        assertNotNull(cs);
        assertEquals(4.0, cs.get("speedMps").asDouble(), 0.15);
        assertTrue(cs.get("dPrimeMeters").asInt() > 100 && cs.get("dPrimeMeters").asInt() < 300,
                "D' " + cs.get("dPrimeMeters"));
        assertEquals(4, body.get("predictions").size());
        // No threshold saved yet: the critical-speed pace is suggested.
        assertTrue(body.get("thresholdPaceSecondsPerKm").isNull());
        assertEquals(cs.get("paceSecondsPerKm").asInt(), body.get("suggestedThresholdPaceSecondsPerKm").asInt());

        // The profile was stored on the session and is not part of the session JSON.
        CompletedSession stored = sessionRepository.findById("hard-300").orElseThrow();
        assertNotNull(stored.getRunProfile());
        assertEquals(4.667, stored.getRunProfile().paceCurve().get(300), 0.01);
        mockMvc.perform(get("/api/sessions/hard-300").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.runProfile").doesNotExist());
    }

    @Test
    void applyThresholdPace_savesCriticalSpeedPaceOnTheUser() throws Exception {
        storeHardEfforts();

        MvcResult result = mockMvc.perform(post("/api/sessions/running/threshold-pace")
                        .param("from", TODAY.minusWeeks(6).toString())
                        .param("to", TODAY.toString())
                        .header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andReturn();
        int pace = objectMapper.readTree(result.getResponse().getContentAsString())
                .get("thresholdPaceSecondsPerKm").asInt();

        User user = userRepository.findById(ATHLETE).orElseThrow();
        assertEquals(pace, user.getFunctionalThresholdPace());
        assertTrue(pace > 230 && pace < 270, "about 4:10/km, got " + pace);
    }

    @Test
    void applyThresholdPace_givenOnlyEasyRuns_isRejected() throws Exception {
        storeImprovingEasyRuns();

        mockMvc.perform(post("/api/sessions/running/threshold-pace")
                        .param("from", TODAY.minusWeeks(8).toString())
                        .param("to", TODAY.toString())
                        .header("Authorization", bearer(token)))
                .andExpect(status().isBadRequest());
        assertNull(userRepository.findById(ATHLETE).orElseThrow().getFunctionalThresholdPace());
    }

    @Test
    void aerobicTrend_givenFallingHeartRateAtSamePace_reportsImprovement() throws Exception {
        storeHardEfforts();
        storeImprovingEasyRuns();

        JsonNode body = getJson("/api/sessions/running/aerobic-trend?from=" + TODAY.minusWeeks(8) + "&to=" + TODAY);

        assertEquals(10, body.get("runs").size());
        assertEquals(178, body.get("maxHeartRate").asInt());
        int included = 0;
        for (JsonNode run : body.get("runs")) {
            if (run.get("included").asBoolean()) {
                included++;
                assertTrue(run.get("sessionId").asText().startsWith("easy-"));
            } else {
                assertFalse(run.get("exclusion").isNull());
            }
        }
        assertEquals(6, included);
        JsonNode trend = body.get("trend");
        assertTrue(trend.get("changePct").asDouble() > 5, "efficiency up ~7 %, got " + trend.get("changePct"));
        assertEquals(6, body.get("weeks").size());
        assertEquals(0.0, body.get("typicalDecouplingPct").asDouble(), 0.5);
    }

    @Test
    void endpoints_rejectReversedRange() throws Exception {
        mockMvc.perform(get("/api/sessions/running/aerobic-trend")
                        .param("from", TODAY.toString())
                        .param("to", TODAY.minusDays(1).toString())
                        .header("Authorization", bearer(token)))
                .andExpect(status().isBadRequest());
    }

    @Test
    void paceProfile_onlyReadsTheCallersRuns() throws Exception {
        storeHardEfforts();
        String other = loginAthlete("someone-else");

        MvcResult result = mockMvc.perform(get("/api/sessions/running/pace-profile")
                        .param("from", TODAY.minusWeeks(6).toString())
                        .param("to", TODAY.toString())
                        .header("Authorization", bearer(other)))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode body = objectMapper.readTree(result.getResponse().getContentAsString());
        assertEquals(0, body.get("runCount").asInt());
        assertTrue(body.get("allTime").isEmpty());
        assertTrue(body.get("criticalSpeed").isNull());
    }
}
