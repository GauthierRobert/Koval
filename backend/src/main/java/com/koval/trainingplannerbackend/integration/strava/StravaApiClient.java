package com.koval.trainingplannerbackend.integration.strava;

import com.koval.trainingplannerbackend.auth.StravaOAuthService;
import com.koval.trainingplannerbackend.auth.StravaTokenResponse;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.exceptions.RateLimitException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;

import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.MediaType;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Component
public class StravaApiClient {

    private static final Logger log = LoggerFactory.getLogger(StravaApiClient.class);
    private static final String ACTIVITIES_URL = "https://www.strava.com/api/v3/athlete/activities";
    private static final String UPLOADS_URL = "https://www.strava.com/api/v3/uploads";
    private static final int PAGE_SIZE = 200;
    private static final long TOKEN_EXPIRY_BUFFER_SECONDS = 60;

    private final StravaOAuthService stravaOAuthService;
    private final UserRepository userRepository;
    private final RestTemplate restTemplate;

    {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(java.time.Duration.ofSeconds(5));
        factory.setReadTimeout(java.time.Duration.ofSeconds(10));
        restTemplate = new RestTemplate(factory);
    }

    public StravaApiClient(StravaOAuthService stravaOAuthService, UserRepository userRepository) {
        this.stravaOAuthService = stravaOAuthService;
        this.userRepository = userRepository;
    }

    public String ensureValidToken(User user) {
        long now = Instant.now().getEpochSecond();
        if (user.getStravaTokenExpiresAt() != null && user.getStravaTokenExpiresAt() > now + TOKEN_EXPIRY_BUFFER_SECONDS) {
            return user.getStravaAccessToken();
        }

        log.info("Refreshing Strava token for user {}", user.getId());
        StravaTokenResponse response = stravaOAuthService.refreshAccessToken(user.getStravaRefreshToken());
        user.setStravaAccessToken(response.accessToken());
        user.setStravaRefreshToken(response.refreshToken());
        user.setStravaTokenExpiresAt(response.expiresAt());
        userRepository.save(user);

        return response.accessToken();
    }

    /**
     * Fetch all activities whose start date is within {@code (afterEpoch, beforeEpoch)}.
     */
    @SuppressWarnings("unchecked")
    public List<Map<String, Object>> fetchActivitiesBetween(User user, long afterEpoch, long beforeEpoch) {
        String token = ensureValidToken(user);
        List<Map<String, Object>> allActivities = new ArrayList<>();
        int page = 1;

        while (true) {
            String url = ACTIVITIES_URL + "?after=" + afterEpoch + "&before=" + beforeEpoch
                    + "&per_page=" + PAGE_SIZE + "&page=" + page;

            HttpHeaders headers = new HttpHeaders();
            headers.setBearerAuth(token);

            try {
                ResponseEntity<List> response = restTemplate.exchange(
                        url, HttpMethod.GET, new HttpEntity<>(headers), List.class);

                List<Map<String, Object>> activities = response.getBody();
                if (activities == null || activities.isEmpty()) break;

                allActivities.addAll(activities);
                if (activities.size() < PAGE_SIZE) break;

                page++;
            } catch (HttpClientErrorException.TooManyRequests e) {
                throw new RateLimitException("Strava API rate limit exceeded");
            }
        }

        return allActivities;
    }

    /**
     * Fetch a single activity by ID.
     */
    @SuppressWarnings("unchecked")
    public Map<String, Object> fetchActivity(User user, String activityId) {
        String token = ensureValidToken(user);
        String url = "https://www.strava.com/api/v3/activities/" + activityId;

        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);

        try {
            ResponseEntity<Map> response = restTemplate.exchange(
                    url, HttpMethod.GET, new HttpEntity<>(headers), Map.class);
            return response.getBody() != null ? response.getBody() : Map.of();
        } catch (HttpClientErrorException.TooManyRequests e) {
            throw new RateLimitException("Strava API rate limit exceeded");
        }
    }

    /**
     * Fetch a single activity, or empty when Strava answers 404 (deleted, or not visible to this
     * athlete). Other errors are thrown so the caller can retry.
     */
    public java.util.Optional<Map<String, Object>> findActivity(User user, String activityId) {
        try {
            Map<String, Object> activity = fetchActivity(user, activityId);
            return activity.isEmpty() ? java.util.Optional.empty() : java.util.Optional.of(activity);
        } catch (HttpClientErrorException.NotFound e) {
            return java.util.Optional.empty();
        }
    }

    /**
     * Whether Koval can still call Strava for this athlete. False when the token refresh or the
     * athlete call is refused with 400/401 (access revoked on Strava); other errors are thrown.
     */
    public boolean hasValidAuthorization(User user) {
        if (user.getStravaRefreshToken() == null || user.getStravaRefreshToken().isBlank()) return false;
        try {
            HttpHeaders headers = new HttpHeaders();
            headers.setBearerAuth(ensureValidToken(user));
            restTemplate.exchange("https://www.strava.com/api/v3/athlete", HttpMethod.GET,
                    new HttpEntity<>(headers), Map.class);
            return true;
        } catch (HttpClientErrorException.Unauthorized | HttpClientErrorException.BadRequest e) {
            return false;
        } catch (HttpClientErrorException.TooManyRequests e) {
            throw new RateLimitException("Strava API rate limit exceeded");
        }
    }

    /**
     * Fetch laps for a single activity.
     */
    @SuppressWarnings("unchecked")
    public List<Map<String, Object>> fetchLaps(User user, String activityId) {
        String token = ensureValidToken(user);
        String url = "https://www.strava.com/api/v3/activities/" + activityId + "/laps";

        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);

        try {
            ResponseEntity<List> response = restTemplate.exchange(
                    url, HttpMethod.GET, new HttpEntity<>(headers), List.class);
            List<Map<String, Object>> laps = response.getBody();
            return laps != null ? laps : List.of();
        } catch (HttpClientErrorException.TooManyRequests e) {
            throw new RateLimitException("Strava API rate limit exceeded");
        } catch (RestClientException e) {
            log.warn("Failed to fetch laps for activity {}: {}", activityId, e.getMessage());
            return List.of();
        }
    }

    /**
     * Uploads a FIT file as a new activity on the user's Strava account (needs the
     * {@code activity:write} scope). Returns Strava's upload status: {@code id},
     * {@code status}, {@code error} and, once processed, {@code activity_id}.
     * Throws {@link HttpClientErrorException} on 4xx (401/403: write permission missing).
     */
    @SuppressWarnings("unchecked")
    public Map<String, Object> uploadFit(User user, byte[] fit, String name, String description,
                                         String externalId, boolean trainer) {
        String token = ensureValidToken(user);
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        headers.setContentType(MediaType.MULTIPART_FORM_DATA);

        MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        body.add("file", new ByteArrayResource(fit) {
            @Override
            public String getFilename() {
                return externalId;
            }
        });
        body.add("data_type", "fit");
        body.add("external_id", externalId);
        if (name != null && !name.isBlank()) body.add("name", name);
        if (description != null) body.add("description", description);
        if (trainer) body.add("trainer", "1");

        try {
            ResponseEntity<Map> response = restTemplate.postForEntity(
                    UPLOADS_URL, new HttpEntity<>(body, headers), Map.class);
            return response.getBody() != null ? response.getBody() : Map.of();
        } catch (HttpClientErrorException.TooManyRequests e) {
            throw new RateLimitException("Strava API rate limit exceeded");
        }
    }

    /** Current status of an upload started with {@link #uploadFit}. */
    @SuppressWarnings("unchecked")
    public Map<String, Object> fetchUpload(User user, String uploadId) {
        String token = ensureValidToken(user);
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        try {
            ResponseEntity<Map> response = restTemplate.exchange(
                    UPLOADS_URL + "/" + uploadId, HttpMethod.GET, new HttpEntity<>(headers), Map.class);
            return response.getBody() != null ? response.getBody() : Map.of();
        } catch (HttpClientErrorException.TooManyRequests e) {
            throw new RateLimitException("Strava API rate limit exceeded");
        }
    }

    /**
     * Give kudos to a Strava activity on behalf of the authenticated user.
     */
    public void giveKudos(User user, String activityId) {
        String token = ensureValidToken(user);
        String url = "https://www.strava.com/api/v3/activities/" + activityId + "/kudos";

        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);

        try {
            restTemplate.postForEntity(url, new HttpEntity<>(headers), Void.class);
        } catch (HttpClientErrorException.TooManyRequests e) {
            throw new RateLimitException("Strava API rate limit exceeded");
        }
    }

    /**
     * Fetch per-second streams for a single activity.
     * Returns a map keyed by stream type (time, watts, heartrate, cadence, velocity_smooth,
     * distance, altitude). The {@code latlng} stream — Strava returns it as a list of
     * {@code [lat, lng]} pairs — is split into two parallel scalar streams keyed "lat" and
     * "lng" so it flows through the same {@code Number}-typed pipeline as the rest.
     * Each value is a List of Numbers.
     */
    @SuppressWarnings("unchecked")
    public Map<String, List<? extends Number>> fetchStreams(User user, String activityId) {
        String token = ensureValidToken(user);
        String url = "https://www.strava.com/api/v3/activities/" + activityId
                + "/streams?keys=time,watts,heartrate,cadence,velocity_smooth,distance,altitude,latlng&key_by_type=true";

        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);

        try {
            ResponseEntity<Map> response = restTemplate.exchange(
                    url, HttpMethod.GET, new HttpEntity<>(headers), Map.class);

            Map<String, Object> body = response.getBody();
            if (body == null) return Map.of();

            // Strava returns { "time": { "data": [...] }, "watts": { "data": [...] }, ... }
            Map<String, List<? extends Number>> result = new java.util.HashMap<>();
            for (Map.Entry<String, Object> entry : body.entrySet()) {
                if (entry.getValue() instanceof Map<?, ?> streamObj) {
                    Object data = ((Map<String, Object>) streamObj).get("data");
                    if (data instanceof List<?> list) {
                        if ("latlng".equals(entry.getKey())) {
                            addLatLngStreams(result, list);
                        } else {
                            result.put(entry.getKey(), (List<? extends Number>) list);
                        }
                    }
                }
            }
            return result;
        } catch (HttpClientErrorException.TooManyRequests e) {
            throw new RateLimitException("Strava API rate limit exceeded");
        } catch (RestClientException e) {
            log.warn("Failed to fetch streams for activity {}: {}", activityId, e.getMessage());
            return Map.of();
        }
    }

    /**
     * Split Strava's {@code latlng} stream (a list of {@code [lat, lng]} pairs) into two
     * index-aligned scalar streams "lat" and "lng". Samples that are missing or malformed
     * become {@code null} so the lists stay aligned with the other per-second streams;
     * {@link FitFileBuilder} encodes those as the FIT "invalid" sentinel.
     */
    private void addLatLngStreams(Map<String, List<? extends Number>> result, List<?> pairs) {
        List<Double> lat = new ArrayList<>(pairs.size());
        List<Double> lng = new ArrayList<>(pairs.size());
        for (Object pair : pairs) {
            if (pair instanceof List<?> p && p.size() == 2
                    && p.get(0) instanceof Number latVal && p.get(1) instanceof Number lngVal) {
                lat.add(latVal.doubleValue());
                lng.add(lngVal.doubleValue());
            } else {
                lat.add(null);
                lng.add(null);
            }
        }
        result.put("lat", lat);
        result.put("lng", lng);
    }
}
