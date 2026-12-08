package com.koval.trainingplannerbackend.integration.wahoo;

import com.koval.trainingplannerbackend.auth.IntegrationProvider;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.RestTemplates;
import com.koval.trainingplannerbackend.config.exceptions.ExternalServiceException;
import com.koval.trainingplannerbackend.integration.oauth.OAuthTokenRefresher;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.util.UriComponentsBuilder;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * OAuth 2.0 client for the Wahoo Cloud API (apps registered at developers.wahooligan.com).
 *
 * <p>Flow: redirect to {@code /oauth/authorize}, Wahoo redirects back with {@code ?code=}, the
 * code is exchanged at {@code /oauth/token}. Access tokens last 2 hours; every refresh returns a
 * new access and refresh token, and the previous pair is revoked once the new access token is
 * used. Wahoo caps each app at 10 unrevoked tokens per user, so tokens are only refreshed right
 * before an API call (never ahead of time).
 *
 * <p>Scopes: {@code user_read} (the Wahoo user id), {@code workouts_read} (history and FIT files),
 * {@code offline_data} (required for the {@code workout_summary} webhook), and
 * {@code workouts_write} / {@code plans_read} / {@code plans_write} for sending planned workouts
 * (a plan file plus a scheduled workout that references it). The app registered in the Wahoo
 * portal must have every scope requested here.
 */
@Service
public class WahooOAuthService {

    private static final Logger log = LoggerFactory.getLogger(WahooOAuthService.class);
    static final String SCOPES = "user_read workouts_read workouts_write plans_read plans_write offline_data";
    static final Duration DEFAULT_TOKEN_LIFETIME = Duration.ofHours(2);
    private static final Duration REFRESH_MARGIN = Duration.ofMinutes(5);

    private final OAuthTokenRefresher tokenRefresher;
    private final RestTemplate restTemplate;
    private final String baseUrl;
    private final String clientId;
    private final String clientSecret;
    private final String redirectUri;
    private final String webhookToken;

    @Autowired
    public WahooOAuthService(UserRepository userRepository,
                             @Value("${wahoo.base-url:https://api.wahooligan.com}") String baseUrl,
                             @Value("${wahoo.client-id:}") String clientId,
                             @Value("${wahoo.client-secret:}") String clientSecret,
                             @Value("${wahoo.redirect-uri:http://localhost:4200/auth/wahoo/callback}") String redirectUri,
                             @Value("${wahoo.webhook-token:}") String webhookToken) {
        this(new OAuthTokenRefresher(userRepository), RestTemplates.withTimeouts(), baseUrl, clientId,
                clientSecret, redirectUri, webhookToken);
    }

    WahooOAuthService(OAuthTokenRefresher tokenRefresher, RestTemplate restTemplate, String baseUrl,
                      String clientId, String clientSecret, String redirectUri, String webhookToken) {
        this.tokenRefresher = tokenRefresher;
        this.restTemplate = restTemplate;
        this.baseUrl = baseUrl;
        this.clientId = clientId;
        this.clientSecret = clientSecret;
        this.redirectUri = redirectUri;
        this.webhookToken = webhookToken;
    }

    public boolean isConfigured() {
        return clientId != null && !clientId.isBlank()
                && clientSecret != null && !clientSecret.isBlank();
    }

    public String getAuthorizationUrl(String state) {
        if (!isConfigured()) {
            throw new IllegalStateException(
                    "Wahoo integration is not configured. Set WAHOO_CLIENT_ID and WAHOO_CLIENT_SECRET.");
        }
        return UriComponentsBuilder.fromUriString(baseUrl + "/oauth/authorize")
                .queryParam("client_id", clientId)
                .queryParam("redirect_uri", redirectUri)
                .queryParam("response_type", "code")
                .queryParam("scope", SCOPES)
                .queryParam("state", state)
                .encode()
                .build()
                .toUriString();
    }

    public WahooTokenResponse exchangeCodeForToken(String code) {
        MultiValueMap<String, String> body = credentials();
        body.add("grant_type", "authorization_code");
        body.add("code", code);
        body.add("redirect_uri", redirectUri);
        Map<String, Object> payload = postToken(body);
        String accessToken = stringOrNull(payload.get("access_token"));
        if (accessToken == null) {
            throw new ExternalServiceException("Wahoo", "Token response is missing access_token");
        }
        return new WahooTokenResponse(accessToken, stringOrNull(payload.get("refresh_token")), expiresAt(payload));
    }

    /** Returns a usable access token, refreshing it (and rotating the refresh token) when it is about to expire. */
    public String ensureValidToken(User user) {
        if (user.getWahooAccessToken() == null) {
            throw new ExternalServiceException("Wahoo", "No Wahoo access token stored for user " + user.getId());
        }
        return tokenRefresher.ensureValidToken(user, IntegrationProvider.WAHOO, REFRESH_MARGIN, this::refreshTokens,
                User::getWahooAccessToken);
    }

    private void refreshTokens(User user) {
        MultiValueMap<String, String> body = credentials();
        body.add("grant_type", "refresh_token");
        body.add("refresh_token", user.getWahooRefreshToken());
        Map<String, Object> payload = postToken(body);
        String accessToken = stringOrNull(payload.get("access_token"));
        if (accessToken == null) {
            throw new ExternalServiceException("Wahoo", "Refresh response is missing access_token");
        }
        user.setWahooAccessToken(accessToken);
        String refreshToken = stringOrNull(payload.get("refresh_token"));
        if (refreshToken != null) user.setWahooRefreshToken(refreshToken);
        user.setWahooTokenExpiresAt(expiresAt(payload));
    }

    /** Revokes every token Koval holds for this user ({@code DELETE /v1/permissions}). Best effort. */
    public void deauthorize(String accessToken) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(accessToken);
        try {
            restTemplate.exchange(baseUrl + "/v1/permissions", HttpMethod.DELETE, new HttpEntity<>(headers), Void.class);
        } catch (RestClientException e) {
            log.warn("Wahoo deauthorize failed: {}", e.getMessage());
        }
    }

    /**
     * Wahoo echoes the app's webhook token in each webhook body (there is no signature). Without a
     * configured token every webhook is rejected. Constant-time comparison.
     */
    public boolean isValidWebhookToken(String token) {
        if (webhookToken == null || webhookToken.isBlank() || token == null) return false;
        return MessageDigest.isEqual(webhookToken.getBytes(StandardCharsets.UTF_8),
                token.getBytes(StandardCharsets.UTF_8));
    }

    private MultiValueMap<String, String> credentials() {
        MultiValueMap<String, String> body = new LinkedMultiValueMap<>();
        body.add("client_id", clientId);
        body.add("client_secret", clientSecret);
        return body;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> postToken(MultiValueMap<String, String> body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_FORM_URLENCODED);
        headers.setAccept(List.of(MediaType.APPLICATION_JSON));
        try {
            ResponseEntity<Map> response = restTemplate.postForEntity(
                    baseUrl + "/oauth/token", new HttpEntity<>(body, headers), Map.class);
            Map<String, Object> payload = response.getBody();
            if (payload == null) throw new ExternalServiceException("Wahoo", "Empty token response");
            return payload;
        } catch (RestClientException e) {
            throw new ExternalServiceException("Wahoo", "Token request failed: " + e.getMessage(), e);
        }
    }

    private static Long expiresAt(Map<String, Object> payload) {
        Object expiresIn = payload.get("expires_in");
        long seconds = expiresIn instanceof Number n && n.longValue() > 0
                ? n.longValue() : DEFAULT_TOKEN_LIFETIME.toSeconds();
        return Instant.now().getEpochSecond() + seconds;
    }

    private static String stringOrNull(Object value) {
        return value == null || String.valueOf(value).isBlank() ? null : String.valueOf(value);
    }

    public record WahooTokenResponse(String accessToken, String refreshToken, Long expiresAt) {}
}
