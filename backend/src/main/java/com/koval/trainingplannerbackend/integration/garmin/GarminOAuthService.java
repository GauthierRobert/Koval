package com.koval.trainingplannerbackend.integration.garmin;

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

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * OAuth 2.0 (Authorization Code + PKCE) client for the Garmin Connect Developer Program, which
 * replaced the OAuth 1.0a flow (retired 31 Dec 2026).
 *
 * <p>The PKCE {@code code_verifier} is derived from the signed OAuth state with
 * {@link GarminPkce}, so nothing has to be stored between {@code /auth} and {@code /callback}
 * (which may hit different Cloud Run instances). Garmin's client id/secret are the
 * {@code GARMIN_CLIENT_ID}/{@code GARMIN_CLIENT_SECRET} of the Developer Portal app.
 */
@Service
public class GarminOAuthService {

    private static final Logger log = LoggerFactory.getLogger(GarminOAuthService.class);

    static final String AUTHORIZE_URL = "https://connect.garmin.com/oauth2Confirm";
    static final String TOKEN_URL = "https://diauth.garmin.com/di-oauth2-service/oauth/token";
    static final String USER_ID_URL = "https://apis.garmin.com/wellness-api/rest/user/id";
    static final String REGISTRATION_URL = "https://apis.garmin.com/wellness-api/rest/user/registration";
    private static final Duration TOKEN_EXPIRY_BUFFER = Duration.ofSeconds(300);
    private static final String LOGIN_STATE_PREFIX = "login.";
    private static final Pattern LOGIN_STATE = Pattern.compile("login\\.[0-9a-f]{32}");
    private static final SecureRandom RANDOM = new SecureRandom();

    private final OAuthTokenRefresher tokenRefresher;
    private final RestTemplate restTemplate;
    private final GarminPkce pkce;
    private final String clientId;
    private final String clientSecret;
    private final String redirectUri;

    @Autowired
    public GarminOAuthService(UserRepository userRepository,
                              @Value("${garmin.client-id:}") String clientId,
                              @Value("${garmin.client-secret:}") String clientSecret,
                              @Value("${garmin.redirect-uri:http://localhost:4200/auth/garmin/callback}") String redirectUri) {
        this(userRepository, RestTemplates.withTimeouts(), clientId, clientSecret, redirectUri);
    }

    GarminOAuthService(UserRepository userRepository, RestTemplate restTemplate,
                       String clientId, String clientSecret, String redirectUri) {
        this.tokenRefresher = new OAuthTokenRefresher(userRepository);
        this.restTemplate = restTemplate;
        this.clientId = clientId;
        this.clientSecret = clientSecret;
        this.redirectUri = redirectUri;
        this.pkce = new GarminPkce(clientSecret);
    }

    public boolean isConfigured() {
        return clientId != null && !clientId.isBlank()
                && clientSecret != null && !clientSecret.isBlank();
    }

    /**
     * A Garmin link is usable only with OAuth 2.0 tokens. Links made with the retired OAuth 1.0a
     * flow have no refresh token and must reconnect.
     */
    public static boolean isConnected(User user) {
        return user.getGarminUserId() != null && user.hasGarminRefreshToken();
    }

    /** URL the user's browser visits to authorize Koval. {@code state} must be the signed state. */
    public String getAuthorizationUrl(String state) {
        if (!isConfigured()) {
            throw new IllegalStateException(
                    "Garmin integration is not configured. Set GARMIN_CLIENT_ID and GARMIN_CLIENT_SECRET.");
        }
        return UriComponentsBuilder.fromUriString(AUTHORIZE_URL)
                .queryParam("response_type", "code")
                .queryParam("client_id", clientId)
                .queryParam("code_challenge", pkce.challengeFor(state))
                .queryParam("code_challenge_method", "S256")
                .queryParam("redirect_uri", redirectUri)
                .queryParam("state", state)
                .encode()
                .build()
                .toUriString();
    }

    /**
     * A fresh sign-in state, {@code login.<32 hex>}. The login page stores it and the callback page
     * checks Garmin sends it back (login CSRF); its PKCE verifier is derived like any other state.
     */
    public String newLoginState() {
        byte[] bytes = new byte[16];
        RANDOM.nextBytes(bytes);
        return LOGIN_STATE_PREFIX + HexFormat.of().formatHex(bytes);
    }

    /** Whether {@code state} has the shape issued by {@link #newLoginState()}. */
    public static boolean isLoginState(String state) {
        return state != null && LOGIN_STATE.matcher(state).matches();
    }

    /** Exchanges the authorization code; {@code state} re-derives the PKCE verifier. */
    public GarminTokenResponse exchangeCodeForToken(String code, String state) {
        MultiValueMap<String, String> body = new LinkedMultiValueMap<>();
        body.add("grant_type", "authorization_code");
        body.add("code", code);
        body.add("code_verifier", pkce.verifierFor(state));
        body.add("redirect_uri", redirectUri);
        return requestToken(body);
    }

    public GarminTokenResponse refresh(String refreshToken) {
        MultiValueMap<String, String> body = new LinkedMultiValueMap<>();
        body.add("grant_type", "refresh_token");
        body.add("refresh_token", refreshToken);
        return requestToken(body);
    }

    /** Returns a valid access token, refreshing (and persisting the rotated tokens) when needed. */
    public String ensureValidToken(User user) {
        return tokenRefresher.ensureValidToken(user, IntegrationProvider.GARMIN, TOKEN_EXPIRY_BUFFER,
                current -> {
                    GarminTokenResponse refreshed = refresh(current.getGarminRefreshToken());
                    current.setGarminAccessToken(refreshed.accessToken());
                    if (refreshed.refreshToken() != null) current.setGarminRefreshToken(refreshed.refreshToken());
                    current.setGarminTokenExpiresAt(refreshed.expiresAt());
                },
                current -> {
                    throw new ExternalServiceException("Garmin",
                            "Garmin is not connected with OAuth 2.0 for user " + current.getId() + "; reconnect required");
                });
    }

    /** The stable Garmin user id, used to route push notifications to the Koval user. */
    @SuppressWarnings("unchecked")
    public String fetchGarminUserId(String accessToken) {
        try {
            ResponseEntity<Map> response = restTemplate.exchange(
                    USER_ID_URL, HttpMethod.GET, new HttpEntity<>(bearer(accessToken)), Map.class);
            Object id = response.getBody() != null ? response.getBody().get("userId") : null;
            if (id == null) throw new ExternalServiceException("Garmin", "Garmin did not return a user id");
            return String.valueOf(id);
        } catch (RestClientException e) {
            throw new ExternalServiceException("Garmin", "User id request failed: " + e.getMessage(), e);
        }
    }

    /** Best-effort: tells Garmin to stop sending this user's data. Failures are logged only. */
    public void deregister(String accessToken) {
        try {
            restTemplate.exchange(REGISTRATION_URL, HttpMethod.DELETE,
                    new HttpEntity<>(bearer(accessToken)), Void.class);
        } catch (RestClientException e) {
            log.warn("Garmin deregistration failed: {}", e.getMessage());
        }
    }

    static HttpHeaders bearer(String accessToken) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(accessToken);
        headers.setAccept(List.of(MediaType.APPLICATION_JSON));
        return headers;
    }

    @SuppressWarnings("unchecked")
    private GarminTokenResponse requestToken(MultiValueMap<String, String> body) {
        body.add("client_id", clientId);
        body.add("client_secret", clientSecret);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_FORM_URLENCODED);
        headers.setAccept(List.of(MediaType.APPLICATION_JSON));
        try {
            ResponseEntity<Map> response = restTemplate.postForEntity(
                    TOKEN_URL, new HttpEntity<>(body, headers), Map.class);
            Map<String, Object> payload = response.getBody();
            if (payload == null || payload.get("access_token") == null) {
                throw new ExternalServiceException("Garmin", "Empty response from Garmin token endpoint");
            }
            Number expiresIn = (Number) payload.get("expires_in");
            Long expiresAt = expiresIn != null ? Instant.now().getEpochSecond() + expiresIn.longValue() : null;
            return new GarminTokenResponse((String) payload.get("access_token"),
                    (String) payload.get("refresh_token"), expiresAt);
        } catch (RestClientException e) {
            throw new ExternalServiceException("Garmin", "Token request failed: " + e.getMessage(), e);
        }
    }

    public record GarminTokenResponse(String accessToken, String refreshToken, Long expiresAt) {}
}
