package com.koval.trainingplannerbackend.integration.coros;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.RestTemplates;
import com.koval.trainingplannerbackend.config.exceptions.ExternalServiceException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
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
 * OAuth 2.0 client for the COROS Partner API (credentials issued by api@coros.com).
 *
 * <p>Flow: redirect to {@code /oauth2/authorize}, COROS redirects back with {@code ?code=},
 * the code is exchanged at {@code /oauth2/accesstoken} for an access token, a refresh token and
 * the user's {@code openId}. COROS access tokens last about 30 days; {@code /oauth2/refresh-token}
 * extends them (and may return a new token). The base URL is configurable
 * ({@code coros.base-url}) since the Partner API documentation is only shared with partners.
 */
@Service
public class CorosOAuthService {

    private static final Logger log = LoggerFactory.getLogger(CorosOAuthService.class);
    static final Duration DEFAULT_TOKEN_LIFETIME = Duration.ofDays(30);
    private static final Duration REFRESH_MARGIN = Duration.ofDays(2);

    private final UserRepository userRepository;
    private final RestTemplate restTemplate;
    private final String baseUrl;
    private final String clientId;
    private final String clientSecret;
    private final String redirectUri;

    @Autowired
    public CorosOAuthService(UserRepository userRepository,
                             @Value("${coros.base-url:https://open.coros.com}") String baseUrl,
                             @Value("${coros.client-id:}") String clientId,
                             @Value("${coros.client-secret:}") String clientSecret,
                             @Value("${coros.redirect-uri:http://localhost:4200/auth/coros/callback}") String redirectUri) {
        this(userRepository, RestTemplates.withTimeouts(), baseUrl, clientId, clientSecret, redirectUri);
    }

    CorosOAuthService(UserRepository userRepository, RestTemplate restTemplate, String baseUrl,
                      String clientId, String clientSecret, String redirectUri) {
        this.userRepository = userRepository;
        this.restTemplate = restTemplate;
        this.baseUrl = baseUrl;
        this.clientId = clientId;
        this.clientSecret = clientSecret;
        this.redirectUri = redirectUri;
    }

    public boolean isConfigured() {
        return clientId != null && !clientId.isBlank()
                && clientSecret != null && !clientSecret.isBlank();
    }

    public String getAuthorizationUrl(String state) {
        if (!isConfigured()) {
            throw new IllegalStateException(
                    "COROS integration is not configured. Set COROS_CLIENT_ID and COROS_CLIENT_SECRET.");
        }
        return UriComponentsBuilder.fromUriString(baseUrl + "/oauth2/authorize")
                .queryParam("client_id", clientId)
                .queryParam("redirect_uri", redirectUri)
                .queryParam("response_type", "code")
                .queryParam("state", state)
                .encode()
                .build()
                .toUriString();
    }

    public CorosTokenResponse exchangeCodeForToken(String code) {
        MultiValueMap<String, String> body = credentials();
        body.add("grant_type", "authorization_code");
        body.add("code", code);
        body.add("redirect_uri", redirectUri);
        Map<String, Object> payload = post("/oauth2/accesstoken", body);
        Object accessToken = payload.get("access_token");
        Object openId = payload.get("openId");
        if (accessToken == null || openId == null) {
            throw new ExternalServiceException("COROS", "Token response is missing access_token or openId");
        }
        return new CorosTokenResponse(String.valueOf(accessToken), stringOrNull(payload.get("refresh_token")),
                expiresAt(payload), String.valueOf(openId));
    }

    /**
     * Returns a usable access token. Tokens close to expiry are refreshed: COROS either returns
     * a new token or extends the current one, so the stored expiry moves forward either way.
     */
    public String ensureValidToken(User user) {
        String accessToken = user.getCorosAccessToken();
        if (accessToken == null) {
            throw new ExternalServiceException("COROS", "No COROS access token stored for user " + user.getId());
        }
        Long expiresAt = user.getCorosTokenExpiresAt();
        long refreshAfter = Instant.now().plus(REFRESH_MARGIN).getEpochSecond();
        if (expiresAt != null && expiresAt > refreshAfter) return accessToken;
        if (user.getCorosRefreshToken() == null) return accessToken;

        log.info("Refreshing COROS token for user {}", user.getId());
        MultiValueMap<String, String> body = credentials();
        body.add("grant_type", "refresh_token");
        body.add("refresh_token", user.getCorosRefreshToken());
        Map<String, Object> payload = post("/oauth2/refresh-token", body);
        String refreshed = stringOrNull(payload.get("access_token"));
        if (refreshed != null) {
            user.setCorosAccessToken(refreshed);
            accessToken = refreshed;
        }
        String newRefresh = stringOrNull(payload.get("refresh_token"));
        if (newRefresh != null) user.setCorosRefreshToken(newRefresh);
        user.setCorosTokenExpiresAt(expiresAt(payload));
        userRepository.save(user);
        return accessToken;
    }

    /** Best-effort revocation when the user disconnects COROS. */
    public void deauthorize(String accessToken) {
        String url = UriComponentsBuilder.fromUriString(baseUrl + "/oauth2/deauthorize")
                .queryParam("token", accessToken).encode().build().toUriString();
        try {
            restTemplate.postForEntity(url, HttpEntity.EMPTY, Map.class);
        } catch (RestClientException e) {
            log.warn("COROS deauthorize failed: {}", e.getMessage());
        }
    }

    /**
     * COROS authenticates webhook calls with the partner's client id and secret in the
     * {@code client} and {@code secret} headers. Constant-time comparison.
     */
    public boolean isValidWebhookCredentials(String client, String secret) {
        if (!isConfigured() || client == null || secret == null) return false;
        boolean clientOk = MessageDigest.isEqual(clientId.getBytes(StandardCharsets.UTF_8),
                client.getBytes(StandardCharsets.UTF_8));
        boolean secretOk = MessageDigest.isEqual(clientSecret.getBytes(StandardCharsets.UTF_8),
                secret.getBytes(StandardCharsets.UTF_8));
        return clientOk & secretOk;
    }

    private MultiValueMap<String, String> credentials() {
        MultiValueMap<String, String> body = new LinkedMultiValueMap<>();
        body.add("client_id", clientId);
        body.add("client_secret", clientSecret);
        return body;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> post(String path, MultiValueMap<String, String> body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_FORM_URLENCODED);
        headers.setAccept(List.of(MediaType.APPLICATION_JSON));
        try {
            ResponseEntity<Map> response = restTemplate.postForEntity(
                    baseUrl + path, new HttpEntity<>(body, headers), Map.class);
            Map<String, Object> payload = response.getBody();
            if (payload == null) throw new ExternalServiceException("COROS", "Empty response from " + path);
            Object result = payload.get("result");
            if (result != null && !CorosApiClient.SUCCESS.equals(String.valueOf(result))) {
                throw new ExternalServiceException("COROS", path + " failed: " + result + " " + payload.get("message"));
            }
            return payload;
        } catch (RestClientException e) {
            throw new ExternalServiceException("COROS", path + " failed: " + e.getMessage(), e);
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

    public record CorosTokenResponse(String accessToken, String refreshToken, Long expiresAt, String openId) {}
}
