package com.koval.trainingplannerbackend.integration.nolio.write;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.config.RestTemplates;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.util.UriComponentsBuilder;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

/**
 * HTTP client for the Nolio API v2 (https://www.nolio.io/api/v2/docs/).
 *
 * v2 rules this client relies on: every path ends with "/" (a missing slash is a 404, never
 * a redirect), ids are opaque prefixed strings ({@code usr_}, {@code ptrn_}, {@code trn_},
 * {@code spt_}), lists return {@code {"data": [...], "has_more": bool}} paginated with
 * {@code starting_after}, updates are PATCH and deletes DELETE (204), and errors are always
 * {@code {"error": {"code": "...", "message": "..."}}}.
 */
@Component
public class NolioApiClient {

    private static final Logger log = LoggerFactory.getLogger(NolioApiClient.class);
    private static final int PAGE_LIMIT = 100;
    private static final int MAX_PAGES = 20;
    private static final int MIGRATION_BATCH = 100;

    private final NolioOAuthService oauthService;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final RestTemplate restTemplate = RestTemplates.withTimeouts();
    private final String apiBaseUrl;

    public NolioApiClient(NolioOAuthService oauthService,
                          @Value("${nolio.api-base-url:https://www.nolio.io/api/v2}") String apiBaseUrl) {
        this.oauthService = oauthService;
        this.apiBaseUrl = apiBaseUrl.endsWith("/") ? apiBaseUrl.substring(0, apiBaseUrl.length() - 1) : apiBaseUrl;
    }

    /** Creates a planned training for the token's owner. Returns the created object (carries its {@code ptrn_} id). */
    public JsonNode createPlannedTraining(User user, Map<String, Object> payload) {
        return exchange(tokenFor(user), HttpMethod.POST, "/planned/trainings/", null, payload);
    }

    /** Partial update; the {@code workout} array, when sent, replaces the stored one as a whole. */
    public JsonNode updatePlannedTraining(User user, String plannedId, Map<String, Object> payload) {
        return exchange(tokenFor(user), HttpMethod.PATCH, "/planned/trainings/" + plannedId + "/", null, payload);
    }

    /** Deletes a planned training. A 404 (already gone) is treated as success. */
    public void deletePlannedTraining(User user, String plannedId) {
        try {
            exchange(tokenFor(user), HttpMethod.DELETE, "/planned/trainings/" + plannedId + "/", null, null);
        } catch (NolioApiException e) {
            if (!e.isNotFound()) throw e;
        }
    }

    /** Planned training detail (the only place the structured {@code workout} is returned), or null when absent. */
    public JsonNode getPlannedTraining(User user, String plannedId) {
        return getOrNull(user, "/planned/trainings/" + plannedId + "/");
    }

    /** Realized training detail, or null when absent / not visible. */
    public JsonNode getRealTraining(User user, String trainingId) {
        return getOrNull(user, "/real/trainings/" + trainingId + "/");
    }

    /** The token owner's identity ({@code id} = {@code usr_...}). Takes a raw token: called before tokens are saved. */
    public JsonNode me(String accessToken) {
        return exchange(accessToken, HttpMethod.GET, "/me/", null, null);
    }

    /** Every sport row of {@code GET sports/}, all pages. */
    public List<JsonNode> listSports(User user) {
        String token = tokenFor(user);
        List<JsonNode> rows = new ArrayList<>();
        String startingAfter = null;
        for (int page = 0; page < MAX_PAGES; page++) {
            String after = startingAfter;
            JsonNode body = exchange(token, HttpMethod.GET, "/sports/", query -> {
                query.queryParam("limit", PAGE_LIMIT);
                if (after != null) query.queryParam("starting_after", after);
            }, null);
            JsonNode data = body == null ? null : body.path("data");
            if (data == null || !data.isArray() || data.isEmpty()) break;
            data.forEach(rows::add);
            if (!body.path("has_more").asBoolean(false)) break;
            startingAfter = data.get(data.size() - 1).path("id").asText(null);
            if (startingAfter == null) break;
        }
        return rows;
    }

    /**
     * Converts stored v1 integer ids to v2 ids with {@code GET migration/ids/} (available until
     * 30 June 2027). Returns v1 id → v2 id; ids Nolio could not resolve are left out.
     */
    public Map<Long, String> migrateIds(User user, String type, Collection<Long> v1Ids) {
        String token = tokenFor(user);
        Map<Long, String> converted = new java.util.HashMap<>();
        List<Long> ids = new ArrayList<>(v1Ids);
        for (int from = 0; from < ids.size(); from += MIGRATION_BATCH) {
            List<Long> batch = ids.subList(from, Math.min(ids.size(), from + MIGRATION_BATCH));
            String joined = String.join(",", batch.stream().map(String::valueOf).toList());
            JsonNode body = exchange(token, HttpMethod.GET, "/migration/ids/", query -> query
                    .queryParam("type", type)
                    .queryParam("ids", joined), null);
            for (JsonNode row : body == null ? objectMapper.createArrayNode() : body.path("data")) {
                if (row.hasNonNull("v1_id") && row.hasNonNull("id")) {
                    converted.put(row.get("v1_id").asLong(), row.get("id").asText());
                }
            }
        }
        return converted;
    }

    private JsonNode getOrNull(User user, String path) {
        try {
            return exchange(tokenFor(user), HttpMethod.GET, path, null, null);
        } catch (NolioApiException e) {
            if (e.isNotFound()) return null;
            throw e;
        }
    }

    private String tokenFor(User user) {
        return oauthService.ensureValidToken(user);
    }

    private JsonNode exchange(String token, HttpMethod method, String path,
                              Consumer<UriComponentsBuilder> query, Object body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setAccept(List.of(MediaType.APPLICATION_JSON));
        headers.setBearerAuth(token);
        if (body != null) {
            headers.setContentType(MediaType.APPLICATION_JSON);
        }
        UriComponentsBuilder uri = UriComponentsBuilder.fromUriString(apiBaseUrl + path);
        if (query != null) query.accept(uri);

        try {
            ResponseEntity<JsonNode> response = restTemplate.exchange(
                    uri.encode().build().toUri(), method, new HttpEntity<>(body, headers), JsonNode.class);
            return response.getBody();
        } catch (RestClientResponseException e) {
            NolioApiException error = NolioApiException.from(method, path, e, objectMapper);
            log.warn("{}", error.getMessage());
            throw error;
        }
    }

    /** A failed v2 call, with the machine-readable {@code error.code} to branch on. */
    public static class NolioApiException extends RuntimeException {
        private final int status;
        private final String code;

        public NolioApiException(String message, int status, String code) {
            super(message);
            this.status = status;
            this.code = code;
        }

        public int status() { return status; }

        public String code() { return code; }

        public boolean isNotFound() { return status == HttpStatus.NOT_FOUND.value(); }

        static NolioApiException from(HttpMethod method, String path, RestClientResponseException e, ObjectMapper mapper) {
            String code = null;
            String detail = e.getResponseBodyAsString();
            try {
                JsonNode error = mapper.readTree(detail).path("error");
                if (error.isObject()) {
                    code = error.path("code").asText(null);
                    detail = error.path("message").asText(detail)
                            + (error.has("fields") ? " " + error.get("fields") : "")
                            + (error.has("scopes") ? " missing scopes " + error.get("scopes") : "");
                }
            } catch (Exception ignored) {
                // not JSON: keep the raw body
            }
            if (detail != null && detail.length() > 300) detail = detail.substring(0, 300);
            String message = "Nolio API " + method + " " + path + " failed: " + e.getStatusCode().value()
                    + (code != null ? " " + code : "")
                    + (detail == null || detail.isBlank() ? "" : " — " + detail);
            return new NolioApiException(message, e.getStatusCode().value(), code);
        }
    }
}
