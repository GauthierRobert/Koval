package com.koval.trainingplannerbackend.training.metrics;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import com.koval.trainingplannerbackend.training.history.fit.FitFileStore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.io.InputStream;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Range power analytics: projections, background curve computation and all-time ranges. */
class PowerCurveServiceIntegrationTest extends BaseIntegrationTest {

    private static final String USER = "pc-athlete";

    @Autowired
    private CompletedSessionRepository repository;
    @Autowired
    private PowerCurveService powerCurveService;
    @Autowired
    private FitFileStore fitFileStore;

    private String token;

    @BeforeEach
    void setup() throws Exception {
        token = loginAthlete(USER);
    }

    private CompletedSession session(String sport, LocalDateTime at, Map<Integer, Double> curve) {
        CompletedSession s = new CompletedSession();
        s.setUserId(USER);
        s.setTitle(sport + " " + at.toLocalDate());
        s.setSportType(sport);
        s.setCompletedAt(at);
        s.setTotalDurationSeconds(3600);
        s.setPowerCurve(curve);
        return repository.save(s);
    }

    private static Map<Integer, Double> curve(double p5s, double p20min) {
        Map<Integer, Double> c = new LinkedHashMap<>();
        c.put(5, p5s);
        c.put(1200, p20min);
        return c;
    }

    private byte[] fitBytes() throws Exception {
        try (InputStream in = getClass().getResourceAsStream("/fit/morning_run_strava.fit")) {
            return in.readAllBytes();
        }
    }

    @Test
    @DisplayName("Range curve uses stored cycling curves only and reports sessions still pending")
    void bestCurveIsPartialWhileCurvesAreComputed() throws Exception {
        LocalDateTime day = LocalDate.now().minusDays(3).atTime(9, 0);
        session("CYCLING", day, curve(900, 300));
        session("RUNNING", day, curve(2000, 1000)); // never part of a power curve

        CompletedSession pending = session("CYCLING", day.plusHours(2), null);
        fitFileStore.store(pending, fitBytes());
        repository.save(pending);

        mockMvc.perform(get("/api/sessions/power-curve")
                        .param("from", LocalDate.now().minusDays(7).toString())
                        .param("to", LocalDate.now().toString())
                        .header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Power-Curve-Pending", "1"))
                .andExpect(jsonPath("$.5").value(900.0))
                .andExpect(jsonPath("$.1200").value(300.0));

        // The background job stores a curve (empty here: the fixture carries no power data).
        Map<Integer, Double> stored = null;
        for (int i = 0; i < 50 && stored == null; i++) {
            Thread.sleep(100);
            stored = repository.findById(pending.getId()).orElseThrow().getPowerCurve();
        }
        assertThat(stored).isNotNull().isEmpty();

        mockMvc.perform(get("/api/sessions/power-curve")
                        .param("from", LocalDate.now().minusDays(7).toString())
                        .param("to", LocalDate.now().toString())
                        .header("Authorization", bearer(token)))
                .andExpect(header().string("X-Power-Curve-Pending", "0"));
    }

    @Test
    @DisplayName("All-time records start at the athlete's earliest session, even before 2020")
    void allTimeRecordsStartAtEarliestSession() throws Exception {
        session("CYCLING", LocalDateTime.of(2016, 5, 1, 8, 0), curve(1100, 320));
        session("CYCLING", LocalDate.now().minusDays(10).atTime(8, 0), curve(950, 340));

        assertThat(powerCurveService.earliestSessionDate(USER)).contains(LocalDate.of(2016, 5, 1));
        assertThat(powerCurveService.getPersonalRecords(USER))
                .containsEntry(5, 1100.0)
                .containsEntry(1200, 340.0);

        mockMvc.perform(get("/api/sessions/power-records")
                        .param("to", LocalDate.now().toString())
                        .header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].durationSeconds").value(5))
                .andExpect(jsonPath("$[0].date").value("2016-05-01"))
                .andExpect(jsonPath("$[1].watts").value(340.0));
    }

    @Test
    @DisplayName("Volume reads projected rows, including block distances when the total is missing")
    void volumeFromProjectedRows() {
        LocalDateTime day = LocalDate.now().minusDays(1).atTime(7, 0);
        CompletedSession s = session("RUNNING", day, null);
        s.setTss(55.0);
        s.setMovingTimeSeconds(3000);
        s.setBlockSummaries(List.of(
                new CompletedSession.BlockSummary("Warm", "WARMUP", 600, 0, 0, 0, 140, 2000.0),
                new CompletedSession.BlockSummary("Main", "INTERVAL", 2400, 0, 0, 0, 160, 8000.0)));
        repository.save(s);

        List<PowerCurveService.VolumeEntry> volume = powerCurveService.computeVolume(
                USER, LocalDate.now().minusDays(7), LocalDate.now(), "month");

        assertThat(volume).hasSize(1);
        assertThat(volume.getFirst().totalTss()).isEqualTo(55.0);
        assertThat(volume.getFirst().totalDurationSeconds()).isEqualTo(3000);
        assertThat(volume.getFirst().totalDistanceMeters()).isEqualTo(10_000.0);
    }

    @Test
    @DisplayName("The session list is paged and capped")
    void sessionListIsPaged() throws Exception {
        for (int i = 0; i < 3; i++) {
            session("CYCLING", LocalDate.now().minusDays(i).atTime(8, 0), null);
        }
        mockMvc.perform(get("/api/sessions").param("size", "2")
                        .header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content", hasSize(2)))
                .andExpect(jsonPath("$.page.totalElements").value(3));
    }

    @Test
    @DisplayName("Calendar and schedule ranges over 400 days are rejected with 400")
    void calendarRangeIsCapped() throws Exception {
        String start = LocalDate.now().minusDays(500).toString();
        String end = LocalDate.now().toString();
        mockMvc.perform(get("/api/sessions/calendar").param("start", start).param("end", end)
                        .header("Authorization", bearer(token)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("DATE_RANGE_TOO_LARGE"));
        mockMvc.perform(get("/api/schedule").param("start", start).param("end", end)
                        .header("Authorization", bearer(token)))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/schedule/club-sessions").param("start", end).param("end", start)
                        .header("Authorization", bearer(token)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_DATE_RANGE"));
        mockMvc.perform(get("/api/sessions/calendar")
                        .param("start", LocalDate.now().minusDays(30).toString()).param("end", end)
                        .header("Authorization", bearer(token)))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("Similar sessions are same sport, within the date window, scored on projected fields")
    void similarSessionsAreBounded() throws Exception {
        LocalDateTime now = LocalDate.now().atTime(8, 0);
        CompletedSession seed = session("CYCLING", now, null);
        seed.setBlockSummaries(List.of(new CompletedSession.BlockSummary("Main", "INTERVAL", 600, 250, 260, 90, 150, null)));
        repository.save(seed);
        CompletedSession near = session("CYCLING", now.minusDays(30), null);
        near.setBlockSummaries(List.of(new CompletedSession.BlockSummary("Main", "INTERVAL", 600, 250, 255, 88, 151, null)));
        repository.save(near);
        session("CYCLING", now.minusDays(800), null); // outside the window
        session("RUNNING", now.minusDays(2), null);    // other sport

        mockMvc.perform(get("/api/sessions/" + seed.getId() + "/similar")
                        .header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].id").value(near.getId()));
    }
}
