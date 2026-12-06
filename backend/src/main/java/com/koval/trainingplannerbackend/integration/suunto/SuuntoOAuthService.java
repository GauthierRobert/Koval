package com.koval.trainingplannerbackend.integration.suunto;

import com.koval.trainingplannerbackend.auth.IntegrationProvider;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.config.RestTemplates;
import com.koval.trainingplannerbackend.config.exceptions.ExternalServiceException;
import com.koval.trainingplannerbackend.integration.oauth.OAuthTokenRefresher;
import com.koval.trainingplannerbackend.integration.oauth.OAuthTokenRequests;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.util.UriComponentsBuilder;

import java.time.Duration;
import java.util.Map;

/**
 * OAuth 2.0 client for the Suunto Cloud API.
 * <p>
 * Flow: redirect to {@link #AUTHORIZE_URL} with client id + redirect uri, Suunto redirects
 * back with {@code ?code=...}, we exchange for an access/refresh token with HTTP Basic auth.
 * The token response includes a {@code user} field (Suunto username) which we store as the
 * external account id.
 */
@Service
public class SuuntoOAuthService {

    private static final String AUTHORIZE_URL = "https://cloudapi-oauth.suunto.com/oauth/authorize";
    private static final String TOKEN_URL = "https://cloudapi-oauth.suunto.com/oauth/token";
    private static final Duration TOKEN_EXPIRY_BUFFER = Duration.ofSeconds(60);

    private final OAuthTokenRefresher tokenRefresher;
    private final RestTemplate restTemplate = RestTemplates.withTimeouts();

    private final String clientId;
    private final String clientSecret;
    private final String redirectUri;

    public SuuntoOAuthService(OAuthTokenRefresher tokenRefresher,
                              @Value("${suunto.client-id:}") String clientId,
                              @Value("${suunto.client-secret:}") String clientSecret,
                              @Value("${suunto.redirect-uri:http://localhost:4200/auth/suunto/callback}") String redirectUri) {
        this.tokenRefresher = tokenRefresher;
        this.clientId = clientId;
        this.clientSecret = clientSecret;
        this.redirectUri = redirectUri;
    }

    public boolean isConfigured() {
        return clientId != null && !clientId.isBlank()
                && clientSecret != null && !clientSecret.isBlank();
    }

    /** Builds the URL the user's browser must visit to authorize Koval against their Suunto account. */
    public String getAuthorizationUrl(String state) {
        if (!isConfigured()) {
            throw new IllegalStateException(
                    "Suunto integration is not configured. Set SUUNTO_CLIENT_ID and SUUNTO_CLIENT_SECRET.");
        }
        return UriComponentsBuilder.fromUriString(AUTHORIZE_URL)
                .queryParam("response_type", "code")
                .queryParam("client_id", clientId)
                .queryParam("redirect_uri", redirectUri)
                .queryParam("scope", "workout")
                .queryParam("state", state)
                .build()
                .toUriString();
    }

    public SuuntoTokenResponse exchangeCodeForToken(String code) {
        MultiValueMap<String, String> body = OAuthTokenRequests.grant("authorization_code");
        body.add("code", code);
        body.add("redirect_uri", redirectUri);
        return requestToken(body);
    }

    public SuuntoTokenResponse refresh(String refreshToken) {
        MultiValueMap<String, String> body = OAuthTokenRequests.grant("refresh_token");
        body.add("refresh_token", refreshToken);
        return requestToken(body);
    }

    /** Returns a valid access token, refreshing if needed (serialized per user, see {@link OAuthTokenRefresher}). */
    public String ensureValidToken(User user) {
        return tokenRefresher.ensureValidToken(user, IntegrationProvider.SUUNTO, TOKEN_EXPIRY_BUFFER,
                current -> applyTokens(current, refresh(current.getSuuntoRefreshToken())),
                current -> {
                    if (current.getSuuntoAccessToken() != null) return current.getSuuntoAccessToken();
                    throw new ExternalServiceException("Suunto", "No Suunto access token stored for user " + current.getId());
                });
    }

    public void applyTokens(User user, SuuntoTokenResponse tokens) {
        user.setSuuntoAccessToken(tokens.accessToken());
        if (tokens.refreshToken() != null) user.setSuuntoRefreshToken(tokens.refreshToken());
        if (tokens.expiresAt() != null) user.setSuuntoTokenExpiresAt(tokens.expiresAt());
        if (tokens.suuntoUserId() != null) user.setSuuntoUserId(tokens.suuntoUserId());
    }

    private SuuntoTokenResponse requestToken(MultiValueMap<String, String> body) {
        Map<String, Object> payload = OAuthTokenRequests.post(restTemplate, "Suunto", TOKEN_URL, body,
                OAuthTokenRequests.formHeaders(clientId, clientSecret));
        // Suunto returns the username in the "user" field of the token payload.
        return new SuuntoTokenResponse(OAuthTokenRequests.text(payload.get("access_token")),
                OAuthTokenRequests.text(payload.get("refresh_token")),
                OAuthTokenRequests.expiresAt(payload),
                OAuthTokenRequests.text(payload.get("user")));
    }

    public record SuuntoTokenResponse(String accessToken, String refreshToken, Long expiresAt, String suuntoUserId) {}
}
