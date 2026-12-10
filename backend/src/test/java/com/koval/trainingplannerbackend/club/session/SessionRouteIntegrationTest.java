package com.koval.trainingplannerbackend.club.session;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import com.koval.trainingplannerbackend.club.membership.ClubMemberRole;
import com.koval.trainingplannerbackend.club.membership.ClubMemberStatus;
import com.koval.trainingplannerbackend.club.membership.ClubMembership;
import com.koval.trainingplannerbackend.club.recurring.RecurringSessionTemplate;
import com.koval.trainingplannerbackend.pacing.dto.RouteCoordinate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.temporal.TemporalAdjusters;
import java.util.List;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.assertj.core.api.Assertions.assertThat;

/** Session lists leave routes out; the route endpoint serves them, also for recurring occurrences. */
class SessionRouteIntegrationTest extends BaseIntegrationTest {

    private static final List<RouteCoordinate> ROUTE = List.of(
            new RouteCoordinate(50.80, 4.38, 80, 0),
            new RouteCoordinate(50.81, 4.39, 95, 1200));

    @Autowired
    private ClubTrainingSessionRepository sessionRepository;

    private String token;

    @BeforeEach
    void member() throws Exception {
        token = loginAthlete("athlete");
        ClubMembership m = new ClubMembership();
        m.setClubId("club1");
        m.setUserId("athlete");
        m.setRole(ClubMemberRole.MEMBER);
        m.setStatus(ClubMemberStatus.ACTIVE);
        m.setJoinedAt(LocalDateTime.now());
        mongoTemplate.save(m);
    }

    @Test
    void storedSession_routeServedSeparatelyFromTheList() throws Exception {
        ClubTrainingSession s = new ClubTrainingSession();
        s.setClubId("club1");
        s.setTitle("Loop");
        s.setCreatedBy("coach");
        s.setScheduledAt(LocalDate.now().plusDays(1).atTime(18, 0));
        s.setGpxFileName("loop.gpx");
        s.setRouteCoordinates(ROUTE);
        String id = sessionRepository.save(s).getId();

        mockMvc.perform(get("/api/clubs/club1/sessions")
                        .header("Authorization", bearer(token))
                        .param("from", LocalDate.now().atStartOfDay().toString())
                        .param("to", LocalDate.now().plusDays(3).atStartOfDay().toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].gpxFileName").value("loop.gpx"))
                .andExpect(jsonPath("$[0].routeCoordinates").value(nullValue()));

        mockMvc.perform(get("/api/clubs/club1/sessions/" + id + "/route").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[1].distance").value(1200.0));
    }

    @Test
    void recurringOccurrence_routeReadWithoutMaterializing() throws Exception {
        RecurringSessionTemplate t = new RecurringSessionTemplate();
        t.setClubId("club1");
        t.setCreatedBy("coach");
        t.setTitle("Weekly loop");
        t.setDayOfWeek(DayOfWeek.WEDNESDAY);
        t.setTimeOfDay(LocalTime.of(18, 0));
        t.setGpxFileName("weekly.gpx");
        t.setRouteCoordinates(ROUTE);
        String templateId = mongoTemplate.save(t).getId();
        LocalDate next = LocalDate.now().plusDays(1).with(TemporalAdjusters.nextOrSame(DayOfWeek.WEDNESDAY));

        mockMvc.perform(get("/api/clubs/club1/sessions/virtual:" + templateId + ":" + next + "/route")
                        .header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)));

        assertThat(sessionRepository.count()).isZero();
    }

    @Test
    void nonMember_isRefused() throws Exception {
        String outsider = loginAthlete("outsider");

        mockMvc.perform(get("/api/clubs/club1/sessions/any/route").header("Authorization", bearer(outsider)))
                .andExpect(status().isForbidden());
    }
}
