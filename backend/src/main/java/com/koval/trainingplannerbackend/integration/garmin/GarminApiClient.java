package com.koval.trainingplannerbackend.integration.garmin;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.config.RestTemplates;
import com.koval.trainingplannerbackend.config.exceptions.ExternalServiceException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;

import java.net.URI;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Garmin Connect Developer Program REST client (OAuth 2.0 Bearer tokens).
 *
 * <p>Activities are not pulled: the Starter tier delivers them by push to
 * {@link GarminWebhookController}. This client covers the Training API (workout push), the
 * activity backfill request (which also answers by push) and FIT downloads from the
 * {@code callbackURL} of {@code activityFiles} notifications.
 */
@Component
public class GarminApiClient {

    private static final Logger log = LoggerFactory.getLogger(GarminApiClient.class);
    static final String BASE_URL = "https://apis.garmin.com";
    private static final String TRAINING_API_BASE = BASE_URL + "/training-api";
    private static final String BACKFILL_URL = BASE_URL + "/wellness-api/rest/backfill/activities";
    private static final String ACTIVITY_FILE_PATH = "/wellness-api/rest/activityFile";

    private final RestTemplate restTemplate;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public GarminApiClient() {
        this(RestTemplates.withTimeouts());
    }

    GarminApiClient(RestTemplate restTemplate) {
        this.restTemplate = restTemplate;
    }

    // ── Activity API ────────────────────────────────────────────────────

    /**
     * Asks Garmin to re-send activity summaries for a time window. Garmin answers with 202 and
     * delivers the data asynchronously to the push endpoint. Returns false when Garmin refuses
     * (for example when the app's tier does not include historical data).
     */
    public boolean requestActivityBackfill(String accessToken, long startEpoch, long endEpoch) {
        String url = BACKFILL_URL + "?summaryStartTimeInSeconds=" + startEpoch
                + "&summaryEndTimeInSeconds=" + endEpoch;
        try {
            restTemplate.exchange(url, HttpMethod.GET,
                    new HttpEntity<>(GarminOAuthService.bearer(accessToken)), Void.class);
            return true;
        } catch (RestClientException e) {
            log.warn("Garmin activity backfill request refused: {}", e.getMessage());
            return false;
        }
    }

    /**
     * Downloads an activity file from the {@code callbackURL} Garmin sent. The URL comes from an
     * unauthenticated notification, so it is only followed when it points at Garmin's activity
     * file endpoint over HTTPS — anything else would let a forged notification make the server
     * send the user's Garmin token to an arbitrary host.
     */
    public Optional<byte[]> downloadActivityFile(String accessToken, String callbackUrl) {
        if (!isGarminActivityFileUrl(callbackUrl)) {
            log.warn("Ignoring Garmin activity file callback outside {}", BASE_URL + ACTIVITY_FILE_PATH);
            return Optional.empty();
        }
        HttpHeaders headers = GarminOAuthService.bearer(accessToken);
        headers.setAccept(List.of(MediaType.APPLICATION_OCTET_STREAM, MediaType.ALL));
        try {
            ResponseEntity<byte[]> response = restTemplate.exchange(
                    URI.create(callbackUrl), HttpMethod.GET, new HttpEntity<>(headers), byte[].class);
            byte[] body = response.getBody();
            return body != null && body.length > 0 ? Optional.of(body) : Optional.empty();
        } catch (RestClientException e) {
            log.warn("Garmin activity file download failed: {}", e.getMessage());
            return Optional.empty();
        }
    }

    static boolean isGarminActivityFileUrl(String url) {
        if (url == null) return false;
        try {
            URI uri = URI.create(url);
            return "https".equals(uri.getScheme())
                    && "apis.garmin.com".equalsIgnoreCase(uri.getHost())
                    && (uri.getPort() == -1 || uri.getPort() == 443)
                    && uri.getUserInfo() == null
                    && uri.getPath() != null && uri.getPath().startsWith(ACTIVITY_FILE_PATH);
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    // ── Training API (write path) ───────────────────────────────────────

    /** Create a workout on Garmin Connect. Returns the Garmin-assigned workoutId. */
    public Optional<String> createWorkout(String accessToken, Map<String, Object> payload) {
        String url = TRAINING_API_BASE + "/workout";
        try {
            ResponseEntity<String> response = restTemplate.exchange(
                    url, HttpMethod.POST, new HttpEntity<>(toJson(payload), jsonHeaders(accessToken)), String.class);
            return parseId(response.getBody(), "workoutId", "id");
        } catch (HttpClientErrorException e) {
            throw new ExternalServiceException("Garmin",
                    "createWorkout failed: " + e.getStatusCode() + " " + e.getResponseBodyAsString(), e);
        } catch (RestClientException e) {
            throw new ExternalServiceException("Garmin", "createWorkout failed: " + e.getMessage(), e);
        }
    }

    /** Replaces a workout. Returns false when Garmin no longer has it (deleted by the user). */
    public boolean updateWorkout(String accessToken, String workoutId, Map<String, Object> payload) {
        String url = TRAINING_API_BASE + "/workout/" + workoutId;
        try {
            restTemplate.exchange(url, HttpMethod.PUT,
                    new HttpEntity<>(toJson(payload), jsonHeaders(accessToken)), Void.class);
            return true;
        } catch (HttpClientErrorException.NotFound e) {
            return false;
        } catch (RestClientException e) {
            throw new ExternalServiceException("Garmin", "updateWorkout failed: " + e.getMessage(), e);
        }
    }

    public void deleteWorkout(String accessToken, String workoutId) {
        String url = TRAINING_API_BASE + "/workout/" + workoutId;
        try {
            restTemplate.exchange(url, HttpMethod.DELETE, new HttpEntity<>(jsonHeaders(accessToken)), Void.class);
        } catch (HttpClientErrorException.NotFound e) {
            // Already gone.
        } catch (RestClientException e) {
            log.warn("Garmin deleteWorkout {} failed: {}", workoutId, e.getMessage());
        }
    }

    /**
     * Schedule a workout on a calendar date. Returns the Garmin-assigned schedule id, which Garmin
     * sends either as a bare number or inside an object: both are read, because losing the id means
     * the entry can never be removed or moved, and every later reschedule would add another one.
     */
    public Optional<String> scheduleWorkout(String accessToken, String workoutId, LocalDate date) {
        String url = TRAINING_API_BASE + "/schedule";
        Map<String, Object> payload = Map.of("workoutId", workoutId, "date", date.toString());
        try {
            ResponseEntity<String> response = restTemplate.exchange(
                    url, HttpMethod.POST, new HttpEntity<>(toJson(payload), jsonHeaders(accessToken)), String.class);
            return parseId(response.getBody(), "workoutScheduleId", "scheduleId", "id");
        } catch (HttpClientErrorException e) {
            throw new ExternalServiceException("Garmin",
                    "scheduleWorkout failed: " + e.getStatusCode() + " " + e.getResponseBodyAsString(), e);
        } catch (RestClientException e) {
            throw new ExternalServiceException("Garmin", "scheduleWorkout failed: " + e.getMessage(), e);
        }
    }

    /**
     * Reads the id Garmin returns after a create: a bare number, or the first of {@code fields}
     * present in a JSON object.
     */
    Optional<String> parseId(String body, String... fields) {
        if (body == null || body.isBlank()) return Optional.empty();
        String trimmed = body.trim();
        if (trimmed.chars().allMatch(Character::isDigit)) return Optional.of(trimmed);
        try {
            JsonNode node = objectMapper.readTree(trimmed);
            if (node.isNumber() || node.isTextual()) return Optional.of(node.asText());
            for (String field : fields) {
                JsonNode id = node.get(field);
                if (id != null && !id.isNull()) return Optional.of(id.asText());
            }
        } catch (JsonProcessingException e) {
            log.warn("Unreadable Garmin create response: {}", trimmed.length() > 200 ? trimmed.substring(0, 200) : trimmed);
        }
        return Optional.empty();
    }

    public void unscheduleWorkout(String accessToken, String scheduleId) {
        String url = TRAINING_API_BASE + "/schedule/" + scheduleId;
        try {
            restTemplate.exchange(url, HttpMethod.DELETE, new HttpEntity<>(jsonHeaders(accessToken)), Void.class);
        } catch (HttpClientErrorException.NotFound e) {
            // Already gone.
        } catch (RestClientException e) {
            log.warn("Garmin unscheduleWorkout {} failed: {}", scheduleId, e.getMessage());
        }
    }

    private String toJson(Map<String, Object> payload) {
        try {
            return objectMapper.writeValueAsString(payload);
        } catch (JsonProcessingException e) {
            throw new ExternalServiceException("Garmin", "Failed to serialize payload", e);
        }
    }

    private static HttpHeaders jsonHeaders(String accessToken) {
        HttpHeaders headers = GarminOAuthService.bearer(accessToken);
        headers.setContentType(MediaType.APPLICATION_JSON);
        return headers;
    }
}
