package com.koval.trainingplannerbackend.integration.wahoo;

import com.koval.trainingplannerbackend.config.RestTemplates;
import com.koval.trainingplannerbackend.config.exceptions.ExternalServiceException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.util.UriComponentsBuilder;

import java.net.URI;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/**
 * Wahoo Cloud API client: the signed-in user, the workout list and one workout, and FIT downloads.
 *
 * <p>Workouts are listed newest first ({@code starts} descending), {@code page}/{@code per_page}.
 * The list may leave {@code workout_summary} null, so {@link #getWorkout} fetches it. Summary
 * numbers often come as strings ({@code "450.00"}). FIT downloads hit Wahoo's CDN, not the API:
 * they do not count against the rate limit and carry no token.
 */
@Component
public class WahooApiClient {

    private static final Logger log = LoggerFactory.getLogger(WahooApiClient.class);
    static final int PAGE_SIZE = 30;

    private final RestTemplate restTemplate;
    private final String baseUrl;
    private final List<String> fitHostSuffixes;

    @Autowired
    public WahooApiClient(@Value("${wahoo.base-url:https://api.wahooligan.com}") String baseUrl,
                          @Value("${wahoo.fit-host-suffixes:wahooligan.com}") String fitHostSuffixes) {
        this(RestTemplates.withTimeouts(), baseUrl, fitHostSuffixes);
    }

    WahooApiClient(RestTemplate restTemplate, String baseUrl, String fitHostSuffixes) {
        this.restTemplate = restTemplate;
        this.baseUrl = baseUrl;
        this.fitHostSuffixes = Arrays.stream(fitHostSuffixes.split(","))
                .map(s -> s.trim().toLowerCase(Locale.ROOT))
                .filter(s -> !s.isEmpty())
                .toList();
    }

    /** The Wahoo user id of the token's owner ({@code GET /v1/user}, scope user_read). */
    public String getUserId(String accessToken) {
        Map<String, Object> user = get(accessToken, baseUrl + "/v1/user");
        Object id = user.get("id");
        if (id == null) throw new ExternalServiceException("Wahoo", "User response has no id");
        return String.valueOf(id);
    }

    /** One page of workouts, newest first. */
    @SuppressWarnings("unchecked")
    public WorkoutPage listWorkouts(String accessToken, int page) {
        String url = UriComponentsBuilder.fromUriString(baseUrl + "/v1/workouts")
                .queryParam("page", page)
                .queryParam("per_page", PAGE_SIZE)
                .build().toUriString();
        Map<String, Object> body = get(accessToken, url);
        Object workouts = body.get("workouts");
        int total = body.get("total") instanceof Number n ? n.intValue() : 0;
        return new WorkoutPage(workouts instanceof List<?> list ? (List<Map<String, Object>>) list : List.of(), total);
    }

    /** One workout with its {@code workout_summary} (null for a planned workout not done yet). */
    public Map<String, Object> getWorkout(String accessToken, String workoutId) {
        return get(accessToken, baseUrl + "/v1/workouts/" + workoutId);
    }

    /**
     * Downloads the FIT file at {@code fitUrl}. Only HTTPS URLs on Wahoo's hosts
     * ({@code wahoo.fit-host-suffixes}) are followed, since the URL can come from a webhook payload.
     */
    public Optional<byte[]> downloadFit(String fitUrl) {
        if (!isWahooFileUrl(fitUrl)) {
            if (fitUrl != null) log.warn("Ignoring Wahoo FIT URL outside {}", fitHostSuffixes);
            return Optional.empty();
        }
        try {
            ResponseEntity<byte[]> response = restTemplate.getForEntity(URI.create(fitUrl), byte[].class);
            byte[] body = response.getBody();
            return body != null && body.length > 0 ? Optional.of(body) : Optional.empty();
        } catch (RestClientException e) {
            log.warn("Wahoo FIT download failed: {}", e.getMessage());
            return Optional.empty();
        }
    }

    boolean isWahooFileUrl(String url) {
        if (url == null || url.isBlank()) return false;
        try {
            URI uri = URI.create(url);
            String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
            return "https".equals(uri.getScheme())
                    && uri.getUserInfo() == null
                    && fitHostSuffixes.stream().anyMatch(s -> host.equals(s) || host.endsWith("." + s));
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> get(String accessToken, String url) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(accessToken);
        headers.setAccept(List.of(MediaType.APPLICATION_JSON));
        try {
            ResponseEntity<Map> response = restTemplate.exchange(url, HttpMethod.GET, new HttpEntity<>(headers), Map.class);
            Map<String, Object> body = response.getBody();
            return body == null ? Map.of() : body;
        } catch (RestClientException e) {
            throw new ExternalServiceException("Wahoo", "GET " + URI.create(url).getPath() + " failed: " + e.getMessage(), e);
        }
    }

    /** @param total the user's workout count across all pages */
    public record WorkoutPage(List<Map<String, Object>> workouts, int total) {}
}
