package com.koval.trainingplannerbackend.integration.wahoo;

import com.koval.trainingplannerbackend.config.RestTemplates;
import com.koval.trainingplannerbackend.config.exceptions.ExternalServiceException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.util.UriComponentsBuilder;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Wahoo Cloud API calls that send planned workouts: plans ({@code /v1/plans}, the plan.json
 * file, scope plans_read/plans_write) and the scheduled workouts that reference them
 * ({@code /v1/workouts}, scope workouts_write). Bodies are form-encoded
 * ({@code plan[file]=data:application/json;base64,...}), as in Wahoo's examples.
 */
@Component
public class WahooPlanApiClient {

    private final RestTemplate restTemplate;
    private final String baseUrl;

    @Autowired
    public WahooPlanApiClient(@Value("${wahoo.base-url:https://api.wahooligan.com}") String baseUrl) {
        this(RestTemplates.withTimeouts(), baseUrl);
    }

    WahooPlanApiClient(RestTemplate restTemplate, String baseUrl) {
        this.restTemplate = restTemplate;
        this.baseUrl = baseUrl;
    }

    /** The id of the plan Koval uploaded under {@code externalId}, if any. */
    @SuppressWarnings("unchecked")
    public Optional<String> findPlanId(String token, String externalId) {
        String url = UriComponentsBuilder.fromUriString(baseUrl + "/v1/plans")
                .queryParam("external_id", externalId).encode().build().toUriString();
        try {
            ResponseEntity<List> response = restTemplate.exchange(url, HttpMethod.GET,
                    new HttpEntity<>(headers(token, false)), List.class);
            List<Map<String, Object>> plans = response.getBody() == null ? List.of() : response.getBody();
            return plans.stream()
                    .filter(p -> externalId.equals(String.valueOf(p.get("external_id"))))
                    .filter(p -> !Boolean.TRUE.equals(p.get("deleted")))
                    .map(p -> String.valueOf(p.get("id")))
                    .findFirst();
        } catch (RestClientException e) {
            throw failure("GET /v1/plans", e);
        }
    }

    public String createPlan(String token, String externalId, String planJson) {
        MultiValueMap<String, String> body = planBody(planJson);
        body.add("plan[external_id]", externalId);
        return idOf(send(token, HttpMethod.POST, baseUrl + "/v1/plans", body), "POST /v1/plans");
    }

    public void updatePlan(String token, String planId, String planJson) {
        send(token, HttpMethod.PUT, baseUrl + "/v1/plans/" + planId, planBody(planJson));
    }

    /** Deletes the plan; already gone counts as success. */
    public void deletePlan(String token, String planId) {
        delete(token, baseUrl + "/v1/plans/" + planId);
    }

    public String createWorkout(String token, ScheduledWorkout workout) {
        return idOf(send(token, HttpMethod.POST, baseUrl + "/v1/workouts", workoutBody(workout)),
                "POST /v1/workouts");
    }

    public void updateWorkout(String token, String workoutId, ScheduledWorkout workout) {
        send(token, HttpMethod.PUT, baseUrl + "/v1/workouts/" + workoutId, workoutBody(workout));
    }

    /** Deletes the scheduled workout; already gone counts as success. */
    public void deleteWorkout(String token, String workoutId) {
        delete(token, baseUrl + "/v1/workouts/" + workoutId);
    }

    private static MultiValueMap<String, String> planBody(String planJson) {
        MultiValueMap<String, String> body = new LinkedMultiValueMap<>();
        body.add("plan[file]", "data:application/json;base64,"
                + Base64.getEncoder().encodeToString(planJson.getBytes(StandardCharsets.UTF_8)));
        body.add("plan[filename]", "plan.json");
        body.add("plan[provider_updated_at]", Instant.now().toString());
        return body;
    }

    private static MultiValueMap<String, String> workoutBody(ScheduledWorkout workout) {
        MultiValueMap<String, String> body = new LinkedMultiValueMap<>();
        body.add("workout[name]", workout.name());
        body.add("workout[workout_token]", workout.workoutToken());
        body.add("workout[workout_type_id]", String.valueOf(workout.workoutTypeId()));
        body.add("workout[starts]", workout.starts().toString());
        body.add("workout[minutes]", String.valueOf(workout.minutes()));
        body.add("workout[plan_id]", workout.planId());
        return body;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> send(String token, HttpMethod method, String url, MultiValueMap<String, String> body) {
        try {
            ResponseEntity<Map> response = restTemplate.exchange(url, method,
                    new HttpEntity<>(body, headers(token, true)), Map.class);
            return response.getBody() == null ? Map.of() : response.getBody();
        } catch (RestClientException e) {
            throw failure(method + " " + pathOf(url), e);
        }
    }

    private void delete(String token, String url) {
        try {
            restTemplate.exchange(url, HttpMethod.DELETE, new HttpEntity<>(headers(token, false)), Void.class);
        } catch (HttpClientErrorException e) {
            if (e.getStatusCode() == HttpStatus.NOT_FOUND || e.getStatusCode() == HttpStatus.GONE) return;
            throw failure("DELETE " + pathOf(url), e);
        } catch (RestClientException e) {
            throw failure("DELETE " + pathOf(url), e);
        }
    }

    private static HttpHeaders headers(String token, boolean form) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        headers.setAccept(List.of(MediaType.APPLICATION_JSON));
        if (form) headers.setContentType(MediaType.APPLICATION_FORM_URLENCODED);
        return headers;
    }

    private static String idOf(Map<String, Object> body, String call) {
        Object id = body.get("id");
        if (id == null) throw new ExternalServiceException("Wahoo", call + " returned no id");
        return id instanceof Number n ? String.valueOf(n.longValue()) : String.valueOf(id);
    }

    private static String pathOf(String url) {
        return UriComponentsBuilder.fromUriString(url).build().getPath();
    }

    private static ExternalServiceException failure(String call, RestClientException e) {
        return new ExternalServiceException("Wahoo", call + " failed: " + e.getMessage(), e);
    }

    /**
     * A workout on the athlete's Wahoo calendar. {@code workoutToken} is Koval's own id for it;
     * {@code starts} is when it is planned (UTC).
     */
    public record ScheduledWorkout(String name, String workoutToken, int workoutTypeId, Instant starts,
                                   int minutes, String planId) {}
}
