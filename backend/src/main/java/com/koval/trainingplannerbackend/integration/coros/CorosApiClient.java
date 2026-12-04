package com.koval.trainingplannerbackend.integration.coros;

import com.koval.trainingplannerbackend.config.RestTemplates;
import com.koval.trainingplannerbackend.config.exceptions.ExternalServiceException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.util.UriComponentsBuilder;

import java.net.URI;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/**
 * COROS Partner API client: activity ("sport") list and FIT downloads.
 *
 * <p>Responses are wrapped as {@code {"result":"0000","message":"OK","data":...}}; any other
 * {@code result} is an error. Dates are {@code yyyyMMdd}, and one list request spans at most
 * {@value #MAX_RANGE_DAYS} days.
 */
@Component
public class CorosApiClient {

    private static final Logger log = LoggerFactory.getLogger(CorosApiClient.class);
    static final String SUCCESS = "0000";
    static final int MAX_RANGE_DAYS = 30;
    private static final DateTimeFormatter DATE = DateTimeFormatter.BASIC_ISO_DATE;

    private final RestTemplate restTemplate;
    private final String baseUrl;
    private final String fitHostSuffix;

    @Autowired
    public CorosApiClient(@Value("${coros.base-url:https://open.coros.com}") String baseUrl,
                          @Value("${coros.fit-host-suffix:coros.com}") String fitHostSuffix) {
        this(RestTemplates.withTimeouts(), baseUrl, fitHostSuffix);
    }

    CorosApiClient(RestTemplate restTemplate, String baseUrl, String fitHostSuffix) {
        this.restTemplate = restTemplate;
        this.baseUrl = baseUrl;
        this.fitHostSuffix = fitHostSuffix.toLowerCase(Locale.ROOT);
    }

    /** Activities whose date falls in [start, end] (inclusive); the range must not exceed 30 days. */
    @SuppressWarnings("unchecked")
    public List<Map<String, Object>> listActivities(String accessToken, String openId,
                                                    LocalDate start, LocalDate end) {
        String url = UriComponentsBuilder.fromUriString(baseUrl + "/v2/coros/sport/list")
                .queryParam("token", accessToken)
                .queryParam("openId", openId)
                .queryParam("startDate", start.format(DATE))
                .queryParam("endDate", end.format(DATE))
                .encode().build().toUriString();
        try {
            ResponseEntity<Map> response = restTemplate.getForEntity(url, Map.class);
            Map<String, Object> body = response.getBody();
            if (body == null) return List.of();
            Object result = body.get("result");
            if (result != null && !SUCCESS.equals(String.valueOf(result))) {
                throw new ExternalServiceException("COROS",
                        "sport/list failed: " + result + " " + body.get("message"));
            }
            Object data = body.get("data");
            return data instanceof List<?> list ? (List<Map<String, Object>>) list : List.of();
        } catch (RestClientException e) {
            throw new ExternalServiceException("COROS", "sport/list failed: " + e.getMessage(), e);
        }
    }

    /**
     * Downloads the FIT file at {@code fitUrl}. Only HTTPS URLs on the COROS domain are followed,
     * since the URL can come from a webhook payload.
     */
    public Optional<byte[]> downloadFit(String fitUrl) {
        if (!isCorosUrl(fitUrl)) {
            if (fitUrl != null) log.warn("Ignoring COROS FIT URL outside *.{}", fitHostSuffix);
            return Optional.empty();
        }
        try {
            ResponseEntity<byte[]> response = restTemplate.getForEntity(URI.create(fitUrl), byte[].class);
            byte[] body = response.getBody();
            return body != null && body.length > 0 ? Optional.of(body) : Optional.empty();
        } catch (RestClientException e) {
            log.warn("COROS FIT download failed: {}", e.getMessage());
            return Optional.empty();
        }
    }

    boolean isCorosUrl(String url) {
        if (url == null || url.isBlank()) return false;
        try {
            URI uri = URI.create(url);
            String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
            return "https".equals(uri.getScheme())
                    && uri.getUserInfo() == null
                    && (host.equals(fitHostSuffix) || host.endsWith("." + fitHostSuffix));
        } catch (IllegalArgumentException e) {
            return false;
        }
    }
}
