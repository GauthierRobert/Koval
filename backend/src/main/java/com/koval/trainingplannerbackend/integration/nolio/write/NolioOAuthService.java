package com.koval.trainingplannerbackend.integration.nolio.write;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.RestTemplates;
import com.koval.trainingplannerbackend.integration.nolio.app.NolioAppCredentials;
import com.koval.trainingplannerbackend.integration.nolio.app.NolioCredentialsResolver;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.util.UriComponentsBuilder;

import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Consumer;

/**
 * OAuth2 client for the Nolio API v2 partner app
 * (migration guide: https://media.cdn.nolio.io/api/migration-v1-to-v2.md, section 4).
 *
 * The authorize/token/deauthorize URLs are the same as in v1; what changes is the
 * v2 {@code client_id}/{@code client_secret} pair and the granular scopes. Refresh
 * tokens rotate on every refresh with no grace period, so refreshes are serialized
 * per user: two parallel refreshes would lock one of them out.
 *
 * Calls go through Koval's shared app or the user's own app, as {@link NolioCredentialsResolver}
 * decides; the sign-in flow always uses the shared app.
 */
@Service
public class NolioOAuthService {

    /** Marks tokens issued by the v2 partner app (see {@link User#getNolioApiVersion()}). */
    public static final int API_VERSION = 2;

    private static final Logger log = LoggerFactory.getLogger(NolioOAuthService.class);
    private static final long TOKEN_EXPIRY_BUFFER_SECONDS = 60;

    private final UserRepository userRepository;
    private final NolioCredentialsResolver credentialsResolver;
    private final RestTemplate restTemplate = RestTemplates.withTimeouts();
    private final Map<String, Object> refreshLocks = new ConcurrentHashMap<>();

    private final String authUrl;
    private final String tokenUrl;
    private final String deauthorizeUrl;
    private final String redirectUri;
    private final String scope;

    public NolioOAuthService(UserRepository userRepository,
                             NolioCredentialsResolver credentialsResolver,
                             @Value("${nolio.auth-url:https://www.nolio.io/api/authorize/}") String authUrl,
                             @Value("${nolio.token-url:https://www.nolio.io/api/token/}") String tokenUrl,
                             @Value("${nolio.deauthorize-url:https://www.nolio.io/api/deauthorize/}") String deauthorizeUrl,
                             @Value("${nolio.redirect-uri:http://localhost:4200/auth/nolio/callback}") String redirectUri,
                             @Value("${nolio.scope:real:read planned:read planned:write planned:delete}") String scope) {
        this.userRepository = userRepository;
        this.credentialsResolver = credentialsResolver;
        this.authUrl = authUrl;
        this.tokenUrl = tokenUrl;
        this.deauthorizeUrl = deauthorizeUrl;
        this.redirectUri = redirectUri;
        this.scope = scope;
    }

    /** True when the user holds tokens from the v2 partner app; v1 tokens are refused by API v2. */
    public static boolean isConnected(User user) {
        return user != null
                && user.getNolioAccessToken() != null
                && Integer.valueOf(API_VERSION).equals(user.getNolioApiVersion());
    }

    /** True when Koval's shared partner app credentials are set (sign-in with Nolio needs them). */
    public boolean isConfigured() {
        return credentialsResolver.shared().isPresent();
    }

    /** Redirect URI registered on the partner app; a user's own app must register it too. */
    public String redirectUri() {
        return redirectUri;
    }

    /** Space-separated scopes requested on authorization. */
    public String scope() {
        return scope;
    }

    /** Authorization URL on Koval's shared app (sign-in flow). */
    public String getAuthorizationUrl(String state) {
        return getAuthorizationUrl(state, sharedCredentials());
    }

    public String getAuthorizationUrl(String state, NolioAppCredentials credentials) {
        return UriComponentsBuilder.fromUriString(authUrl)
                .queryParam("client_id", credentials.clientId())
                .queryParam("response_type", "code")
                .queryParam("redirect_uri", redirectUri)
                .queryParam("scope", scope)
                .queryParam("state", state)
                .encode()
                .build()
                .toUriString();
    }

    /** Code exchange on Koval's shared app (sign-in flow). */
    public NolioTokenResponse exchangeCodeForToken(String code) {
        return exchangeCodeForToken(code, sharedCredentials());
    }

    public NolioTokenResponse exchangeCodeForToken(String code, NolioAppCredentials credentials) {
        return requestToken(credentials, form("authorization_code", body -> {
            body.add("code", code);
            body.add("redirect_uri", redirectUri);
        }));
    }

    /** Returns a valid access token for the user, refreshing (once, serialized) if needed. */
    public String ensureValidToken(User user) {
        if (hasFreshToken(user)) {
            return user.getNolioAccessToken();
        }
        synchronized (refreshLocks.computeIfAbsent(user.getId(), id -> new Object())) {
            // Another thread may have rotated the tokens while we waited: reload before refreshing,
            // since the refresh token we hold is invalid once used.
            User current = userRepository.findById(user.getId()).orElse(user);
            if (hasFreshToken(current)) {
                copyTokens(current, user);
                return current.getNolioAccessToken();
            }
            if (current.getNolioRefreshToken() == null) {
                throw new NolioAuthException("No Nolio refresh token stored for user " + user.getId());
            }
            NolioAppCredentials credentials = credentialsResolver.forUser(user.getId())
                    .orElseThrow(() -> new NolioAuthException("No Nolio app configured for user " + user.getId()));
            log.info("Refreshing Nolio token for user {} ({} app)", user.getId(),
                    credentials.isPersonal() ? "personal" : "shared");
            NolioTokenResponse refreshed = requestToken(credentials, form("refresh_token",
                    body -> body.add("refresh_token", current.getNolioRefreshToken())));
            applyTokens(current, refreshed);
            userRepository.save(current);
            copyTokens(current, user);
            return refreshed.accessToken();
        }
    }

    public void applyTokens(User user, NolioTokenResponse tokens) {
        user.setNolioAccessToken(tokens.accessToken());
        if (tokens.refreshToken() != null) {
            user.setNolioRefreshToken(tokens.refreshToken());
        }
        user.setNolioTokenExpiresAt(tokens.expiresAt());
        user.setNolioApiVersion(API_VERSION);
    }

    /** Best-effort revocation of the user's authorization on Nolio's side. */
    public void deauthorize(String accessToken) {
        if (accessToken == null) return;
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(accessToken);
        try {
            restTemplate.postForEntity(deauthorizeUrl, new HttpEntity<>(null, headers), Void.class);
        } catch (RuntimeException e) {
            log.info("Nolio deauthorize failed (ignored): {}", e.getMessage());
        }
    }

    private static boolean hasFreshToken(User user) {
        long now = Instant.now().getEpochSecond();
        return user.getNolioAccessToken() != null
                && user.getNolioTokenExpiresAt() != null
                && user.getNolioTokenExpiresAt() > now + TOKEN_EXPIRY_BUFFER_SECONDS;
    }

    private static void copyTokens(User from, User to) {
        to.setNolioAccessToken(from.getNolioAccessToken());
        to.setNolioRefreshToken(from.getNolioRefreshToken());
        to.setNolioTokenExpiresAt(from.getNolioTokenExpiresAt());
        to.setNolioApiVersion(from.getNolioApiVersion());
    }

    @SuppressWarnings("unchecked")
    private NolioTokenResponse requestToken(NolioAppCredentials credentials, MultiValueMap<String, String> body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_FORM_URLENCODED);
        headers.setBasicAuth(credentials.clientId(), credentials.clientSecret());

        ResponseEntity<Map> response;
        try {
            response = restTemplate.postForEntity(tokenUrl, new HttpEntity<>(body, headers), Map.class);
        } catch (RestClientResponseException e) {
            // 400 on refresh = the user revoked access or the refresh token was already used;
            // 403 access_denied = development app user limit or wrong app type.
            throw new NolioAuthException("Nolio token endpoint returned " + e.getStatusCode()
                    + ": " + e.getResponseBodyAsString());
        }

        Map<String, Object> payload = response.getBody();
        if (payload == null || payload.get("access_token") == null) {
            throw new NolioAuthException("Empty response from Nolio token endpoint");
        }

        Number expiresIn = (Number) payload.get("expires_in");
        Long expiresAt = Instant.now().getEpochSecond() + (expiresIn != null ? expiresIn.longValue() : 0);
        return new NolioTokenResponse(
                (String) payload.get("access_token"),
                (String) payload.get("refresh_token"),
                expiresAt,
                (String) payload.get("scope"));
    }

    private MultiValueMap<String, String> form(String grantType, Consumer<MultiValueMap<String, String>> extra) {
        MultiValueMap<String, String> body = new LinkedMultiValueMap<>();
        body.add("grant_type", grantType);
        extra.accept(body);
        return body;
    }

    private NolioAppCredentials sharedCredentials() {
        return credentialsResolver.shared().orElseThrow(() -> new IllegalStateException(
                "Nolio integration not configured. Set NOLIO_CLIENT_ID and NOLIO_CLIENT_SECRET "
                        + "(credentials of the Nolio API v2 partner app) on the backend."));
    }

    /** {@code scope} is what the user actually granted: the consent screen lets them untick scopes. */
    public record NolioTokenResponse(String accessToken, String refreshToken, Long expiresAt, String scope) {

        public boolean grants(String requiredScope) {
            if (scope == null) return true; // not reported: assume the requested scopes
            for (String granted : scope.split(" ")) {
                if (granted.equals(requiredScope)) return true;
            }
            return false;
        }
    }

    public static class NolioAuthException extends RuntimeException {
        public NolioAuthException(String message) { super(message); }
    }
}
