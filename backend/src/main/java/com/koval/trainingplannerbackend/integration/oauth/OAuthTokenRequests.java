package com.koval.trainingplannerbackend.integration.oauth;

import com.koval.trainingplannerbackend.config.exceptions.ExternalServiceException;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/** Helpers for the form-encoded OAuth 2.0 token requests of the connected apps. */
public final class OAuthTokenRequests {

    private OAuthTokenRequests() {}

    /** A form body with {@code grant_type} set. */
    public static MultiValueMap<String, String> grant(String grantType) {
        MultiValueMap<String, String> body = new LinkedMultiValueMap<>();
        body.add("grant_type", grantType);
        return body;
    }

    /** Form + JSON headers, with HTTP Basic client authentication when {@code clientId} is given. */
    public static HttpHeaders formHeaders(String clientId, String clientSecret) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_FORM_URLENCODED);
        headers.setAccept(List.of(MediaType.APPLICATION_JSON));
        if (clientId != null) headers.setBasicAuth(clientId, clientSecret);
        return headers;
    }

    /**
     * POSTs the form to the token endpoint and returns the JSON payload. A transport error or an
     * empty body is an {@link ExternalServiceException} naming {@code provider}.
     */
    @SuppressWarnings("unchecked")
    public static Map<String, Object> post(RestTemplate restTemplate, String provider, String url,
                                           MultiValueMap<String, String> body, HttpHeaders headers) {
        try {
            ResponseEntity<Map> response = restTemplate.postForEntity(url, new HttpEntity<>(body, headers), Map.class);
            Map<String, Object> payload = response.getBody();
            if (payload == null) {
                throw new ExternalServiceException(provider, "Empty response from " + provider + " token endpoint");
            }
            return payload;
        } catch (RestClientException e) {
            throw new ExternalServiceException(provider, "Token request failed: " + e.getMessage(), e);
        }
    }

    /** {@code now + expires_in} as epoch seconds, or null when the payload has no {@code expires_in}. */
    public static Long expiresAt(Map<String, Object> payload) {
        return payload.get("expires_in") instanceof Number expiresIn
                ? Instant.now().getEpochSecond() + expiresIn.longValue()
                : null;
    }

    /** The value as a string, or null when absent. */
    public static String text(Object value) {
        return value == null ? null : String.valueOf(value);
    }
}
