package com.koval.trainingplannerbackend.integration.polar;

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
 * OAuth 2.0 client for Polar AccessLink.
 * <p>
 * Flow: redirect user to {@link #AUTHORIZE_URL} with our client id + redirect uri, Polar redirects
 * back with {@code ?code=...}, we exchange for an access/refresh token with HTTP Basic auth.
 * <p>
 * Polar requires a one-time {@code POST /v3/users} call after the first token exchange to register
 * the user in AccessLink — see {@link PolarApiClient#registerUser}.
 */
@Service
public class PolarOAuthService {

    private static final String AUTHORIZE_URL = "https://flow.polar.com/oauth2/authorization";
    private static final String TOKEN_URL = "https://polarremote.com/v2/oauth2/token";
    private static final Duration TOKEN_EXPIRY_BUFFER = Duration.ofSeconds(60);

    private final OAuthTokenRefresher tokenRefresher;
    private final RestTemplate restTemplate = RestTemplates.withTimeouts();

    private final String clientId;
    private final String clientSecret;
    private final String redirectUri;

    public PolarOAuthService(OAuthTokenRefresher tokenRefresher,
                             @Value("${polar.client-id:}") String clientId,
                             @Value("${polar.client-secret:}") String clientSecret,
                             @Value("${polar.redirect-uri:http://localhost:4200/auth/polar/callback}") String redirectUri) {
        this.tokenRefresher = tokenRefresher;
        this.clientId = clientId;
        this.clientSecret = clientSecret;
        this.redirectUri = redirectUri;
    }

    public boolean isConfigured() {
        return clientId != null && !clientId.isBlank()
                && clientSecret != null && !clientSecret.isBlank();
    }

    /** Builds the URL the user's browser must visit to authorize Koval against their Polar account. */
    public String getAuthorizationUrl(String state) {
        if (!isConfigured()) {
            throw new IllegalStateException(
                    "Polar integration is not configured. Set POLAR_CLIENT_ID and POLAR_CLIENT_SECRET.");
        }
        return UriComponentsBuilder.fromUriString(AUTHORIZE_URL)
                .queryParam("response_type", "code")
                .queryParam("client_id", clientId)
                .queryParam("redirect_uri", redirectUri)
                .queryParam("scope", "accesslink.read_all")
                .queryParam("state", state)
                .build()
                .toUriString();
    }

    public PolarTokenResponse exchangeCodeForToken(String code) {
        MultiValueMap<String, String> body = OAuthTokenRequests.grant("authorization_code");
        body.add("code", code);
        body.add("redirect_uri", redirectUri);
        return requestToken(body);
    }

    public PolarTokenResponse refresh(String refreshToken) {
        MultiValueMap<String, String> body = OAuthTokenRequests.grant("refresh_token");
        body.add("refresh_token", refreshToken);
        return requestToken(body);
    }

    /** Returns a valid access token, refreshing if needed (serialized per user, see {@link OAuthTokenRefresher}). */
    public String ensureValidToken(User user) {
        return tokenRefresher.ensureValidToken(user, IntegrationProvider.POLAR, TOKEN_EXPIRY_BUFFER,
                current -> applyTokens(current, refresh(current.getPolarRefreshToken())),
                current -> {
                    // Polar v2 long-lived tokens (no refresh token issued) — return what we have.
                    if (current.getPolarAccessToken() != null) return current.getPolarAccessToken();
                    throw new ExternalServiceException("Polar", "No Polar access token stored for user " + current.getId());
                });
    }

    public void applyTokens(User user, PolarTokenResponse tokens) {
        user.setPolarAccessToken(tokens.accessToken());
        if (tokens.refreshToken() != null) user.setPolarRefreshToken(tokens.refreshToken());
        if (tokens.expiresAt() != null) user.setPolarTokenExpiresAt(tokens.expiresAt());
        if (tokens.polarUserId() != null) user.setPolarUserId(tokens.polarUserId());
    }

    private PolarTokenResponse requestToken(MultiValueMap<String, String> body) {
        Map<String, Object> payload = OAuthTokenRequests.post(restTemplate, "Polar", TOKEN_URL, body,
                OAuthTokenRequests.formHeaders(clientId, clientSecret));
        // Polar returns x_user_id (numeric) on the initial exchange.
        return new PolarTokenResponse(OAuthTokenRequests.text(payload.get("access_token")),
                OAuthTokenRequests.text(payload.get("refresh_token")),
                OAuthTokenRequests.expiresAt(payload),
                OAuthTokenRequests.text(payload.get("x_user_id")));
    }

    public record PolarTokenResponse(String accessToken, String refreshToken, Long expiresAt, String polarUserId) {}
}
