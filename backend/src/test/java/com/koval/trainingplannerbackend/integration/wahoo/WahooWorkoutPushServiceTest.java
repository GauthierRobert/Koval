package com.koval.trainingplannerbackend.integration.wahoo;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncPayload;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncSourceType;
import com.koval.trainingplannerbackend.training.model.BlockType;
import com.koval.trainingplannerbackend.training.model.CyclingTraining;
import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.model.WorkoutElement;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestTemplate;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Base64;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withResourceNotFound;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class WahooWorkoutPushServiceTest {

    private static final String BASE = "https://api.wahoo.test";
    private static final LocalDate DAY = LocalDate.of(2026, 12, 10);

    private MockRestServiceServer server;
    private WahooWorkoutPushService service;
    private User athlete;
    private WorkoutSyncPayload payload;

    @BeforeEach
    void setUp() {
        RestTemplate restTemplate = new RestTemplate();
        server = MockRestServiceServer.bindTo(restTemplate).build();
        WahooOAuthService oauth = mock(WahooOAuthService.class);
        service = new WahooWorkoutPushService(oauth, new WahooPlanApiClient(restTemplate, BASE), new ObjectMapper());

        athlete = new User();
        athlete.setId("u1");
        athlete.setFtp(250);
        athlete.setTimeZone("Europe/Brussels");
        athlete.setWahooUserId("60462");
        athlete.setWahooAccessToken("at");
        when(oauth.ensureValidToken(athlete)).thenReturn("at");

        CyclingTraining training = new CyclingTraining();
        training.setTitle("Sweet spot");
        training.setSportType(SportType.CYCLING);
        training.setBlocks(List.of(new WorkoutElement(null, null, null, null, BlockType.INTERVAL, 2700, null,
                null, null, 90, null, null, null, null, null, null, null, null, null)));
        payload = new WorkoutSyncPayload("u1", WorkoutSyncSourceType.SCHEDULED_WORKOUT, "sw1", training, DAY,
                "Sweet spot", null);
    }

    @Test
    void push_uploadsPlanThenSchedulesWorkoutOnIt() {
        server.expect(requestTo(BASE + "/v1/plans?external_id=koval-sw1"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header("Authorization", "Bearer at"))
                .andRespond(withSuccess("[]", MediaType.APPLICATION_JSON));
        server.expect(requestTo(BASE + "/v1/plans"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(content().formDataContains(java.util.Map.of(
                        "plan[external_id]", "koval-sw1", "plan[filename]", "plan.json")))
                .andExpect(request -> {
                    String body = ((org.springframework.mock.http.client.MockClientHttpRequest) request).getBodyAsString();
                    String file = java.net.URLDecoder.decode(body.replaceAll(".*plan%5Bfile%5D=([^&]*).*", "$1"),
                            StandardCharsets.UTF_8);
                    assertThat(file).startsWith("data:application/json;base64,");
                    String json = new String(Base64.getDecoder().decode(file.substring(file.indexOf(',') + 1)),
                            StandardCharsets.UTF_8);
                    assertThat(json).contains("\"ftp\":250", "\"type\":\"ftp\"");
                })
                .andRespond(withSuccess("{\"id\":5}", MediaType.APPLICATION_JSON));
        server.expect(requestTo(BASE + "/v1/workouts"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(content().formDataContains(java.util.Map.of(
                        "workout[plan_id]", "5", "workout[workout_type_id]", "0", "workout[minutes]", "45",
                        "workout[workout_token]", "koval-sw1",
                        "workout[starts]", Instant.parse("2026-12-10T07:00:00Z").toString())))
                .andRespond(withSuccess("{\"id\":56519}", MediaType.APPLICATION_JSON));

        Optional<String> ref = service.push(athlete, payload);

        assertThat(ref).contains("56519:5");
        server.verify();
    }

    @Test
    void push_existingPlanWithSameExternalId_isReused() {
        server.expect(requestTo(BASE + "/v1/plans?external_id=koval-sw1"))
                .andRespond(withSuccess("[{\"id\":7,\"external_id\":\"koval-sw1\",\"deleted\":false}]",
                        MediaType.APPLICATION_JSON));
        server.expect(requestTo(BASE + "/v1/plans/7")).andExpect(method(HttpMethod.PUT))
                .andRespond(withSuccess("{\"id\":7}", MediaType.APPLICATION_JSON));
        server.expect(requestTo(BASE + "/v1/workouts")).andExpect(method(HttpMethod.POST))
                .andRespond(withSuccess("{\"id\":9}", MediaType.APPLICATION_JSON));

        assertThat(service.push(athlete, payload)).contains("9:7");
        server.verify();
    }

    @Test
    void update_rewritesPlanAndMovesWorkout() {
        server.expect(requestTo(BASE + "/v1/plans/5")).andExpect(method(HttpMethod.PUT))
                .andRespond(withSuccess("{\"id\":5}", MediaType.APPLICATION_JSON));
        server.expect(requestTo(BASE + "/v1/workouts/56519")).andExpect(method(HttpMethod.PUT))
                .andRespond(withSuccess("{\"id\":56519}", MediaType.APPLICATION_JSON));

        assertThat(service.update(athlete, payload, "56519:5")).contains("56519:5");
        server.verify();
    }

    @Test
    void update_workoutGoneAtWahoo_sendsItAgain() {
        server.expect(requestTo(BASE + "/v1/plans/5")).andExpect(method(HttpMethod.PUT))
                .andRespond(withSuccess("{\"id\":5}", MediaType.APPLICATION_JSON));
        server.expect(requestTo(BASE + "/v1/workouts/56519")).andExpect(method(HttpMethod.PUT))
                .andRespond(withResourceNotFound());
        server.expect(requestTo(BASE + "/v1/workouts/56519")).andExpect(method(HttpMethod.DELETE))
                .andRespond(withResourceNotFound());
        server.expect(requestTo(BASE + "/v1/plans?external_id=koval-sw1"))
                .andRespond(withSuccess("[{\"id\":5,\"external_id\":\"koval-sw1\"}]", MediaType.APPLICATION_JSON));
        server.expect(requestTo(BASE + "/v1/plans/5")).andExpect(method(HttpMethod.PUT))
                .andRespond(withSuccess("{\"id\":5}", MediaType.APPLICATION_JSON));
        server.expect(requestTo(BASE + "/v1/workouts")).andExpect(method(HttpMethod.POST))
                .andRespond(withSuccess("{\"id\":60000}", MediaType.APPLICATION_JSON));

        assertThat(service.update(athlete, payload, "56519:5")).contains("60000:5");
        server.verify();
    }

    @Test
    void delete_removesWorkoutThenPlan_alreadyGoneIsFine() {
        server.expect(requestTo(BASE + "/v1/workouts/56519")).andExpect(method(HttpMethod.DELETE))
                .andRespond(withResourceNotFound());
        server.expect(requestTo(BASE + "/v1/plans/5")).andExpect(method(HttpMethod.DELETE))
                .andRespond(withSuccess());

        service.delete(athlete, "56519:5");

        server.verify();
    }

    @Test
    void starts_isEightAmInTheAthletesZone() {
        assertThat(WahooWorkoutPushService.starts(DAY, "Europe/Brussels")).isEqualTo(Instant.parse("2026-12-10T07:00:00Z"));
        assertThat(WahooWorkoutPushService.starts(DAY, null)).isEqualTo(Instant.parse("2026-12-10T08:00:00Z"));
        assertThat(WahooWorkoutPushService.starts(DAY, "Not/AZone")).isEqualTo(Instant.parse("2026-12-10T08:00:00Z"));
    }
}
