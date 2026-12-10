package com.koval.trainingplannerbackend.integration.garmin;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.exceptions.ExternalServiceException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.util.UriComponentsBuilder;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class GarminOAuthServiceTest {

    private static final String STATE = "user-1.9999999999.sig";
    private static final String REDIRECT = "https://app.koval.test/auth/garmin/callback";

    private UserRepository userRepository;
    private MockRestServiceServer server;
    private GarminOAuthService service;

    @BeforeEach
    void setUp() {
        userRepository = mock(UserRepository.class);
        RestTemplate restTemplate = new RestTemplate();
        server = MockRestServiceServer.bindTo(restTemplate).build();
        service = new GarminOAuthService(userRepository, restTemplate, "client-id", "client-secret", REDIRECT);
    }

    @Test
    void authorizationUrl_carriesS256ChallengeOfTheDerivedVerifier() throws Exception {
        var params = UriComponentsBuilder.fromUriString(service.getAuthorizationUrl(STATE)).build().getQueryParams();

        String verifier = new GarminPkce("client-secret").verifierFor(STATE);
        String expectedChallenge = Base64.getUrlEncoder().withoutPadding().encodeToString(
                MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)));
        assertThat(params.getFirst("response_type")).isEqualTo("code");
        assertThat(params.getFirst("client_id")).isEqualTo("client-id");
        assertThat(params.getFirst("code_challenge_method")).isEqualTo("S256");
        assertThat(params.getFirst("code_challenge")).isEqualTo(expectedChallenge);
        assertThat(verifier).hasSize(43).matches("[A-Za-z0-9_-]+");
    }

    @Test
    void loginState_isFreshAndRecognised() {
        String state = service.newLoginState();

        assertThat(state).matches("login\\.[0-9a-f]{32}").isNotEqualTo(service.newLoginState());
        assertThat(GarminOAuthService.isLoginState(state)).isTrue();
        // A link state (signed userId) or anything else is not a sign-in state.
        assertThat(GarminOAuthService.isLoginState(STATE)).isFalse();
        assertThat(GarminOAuthService.isLoginState("login.")).isFalse();
        assertThat(GarminOAuthService.isLoginState(null)).isFalse();
    }

    @Test
    void verifier_isUniquePerState() {
        GarminPkce pkce = new GarminPkce("client-secret");
        assertThat(pkce.verifierFor("a")).isNotEqualTo(pkce.verifierFor("b"));
        assertThat(pkce.verifierFor("a")).isEqualTo(pkce.verifierFor("a"));
    }

    @Test
    void exchangeCode_sendsVerifierAndParsesTokens() {
        String verifier = new GarminPkce("client-secret").verifierFor(STATE);
        server.expect(requestTo(GarminOAuthService.TOKEN_URL))
                .andExpect(method(HttpMethod.POST))
                .andExpect(content().formDataContains(java.util.Map.of(
                        "grant_type", "authorization_code",
                        "code", "the-code",
                        "code_verifier", verifier,
                        "client_id", "client-id",
                        "client_secret", "client-secret")))
                .andRespond(withSuccess("""
                        {"access_token":"at","refresh_token":"rt","expires_in":86400}
                        """, MediaType.APPLICATION_JSON));

        GarminOAuthService.GarminTokenResponse tokens = service.exchangeCodeForToken("the-code", STATE);

        assertThat(tokens.accessToken()).isEqualTo("at");
        assertThat(tokens.refreshToken()).isEqualTo("rt");
        assertThat(tokens.expiresAt()).isGreaterThan(Instant.now().getEpochSecond() + 86000);
        server.verify();
    }

    @Test
    void ensureValidToken_refreshesExpiredTokenAndPersistsRotation() {
        User user = connectedUser(Instant.now().getEpochSecond() - 10);
        server.expect(requestTo(GarminOAuthService.TOKEN_URL))
                .andExpect(content().formDataContains(java.util.Map.of(
                        "grant_type", "refresh_token", "refresh_token", "old-rt")))
                .andRespond(withSuccess("""
                        {"access_token":"new-at","refresh_token":"new-rt","expires_in":86400}
                        """, MediaType.APPLICATION_JSON));

        assertThat(service.ensureValidToken(user)).isEqualTo("new-at");
        assertThat(user.getGarminRefreshToken()).isEqualTo("new-rt");
        verify(userRepository).save(user);
    }

    @Test
    void ensureValidToken_keepsFreshToken() {
        User user = connectedUser(Instant.now().getEpochSecond() + 3600);

        assertThat(service.ensureValidToken(user)).isEqualTo("old-at");
        verify(userRepository, never()).save(user);
    }

    @Test
    void legacyOAuth1Link_isNotConnectedAndCannotGetToken() {
        User legacy = new User();
        legacy.setId("u");
        legacy.setGarminUserId("g-1");
        legacy.setGarminAccessToken("oauth1-token");
        legacy.setGarminAccessTokenSecret("oauth1-secret");

        assertThat(GarminOAuthService.isConnected(legacy)).isFalse();
        assertThatThrownBy(() -> service.ensureValidToken(legacy)).isInstanceOf(ExternalServiceException.class);
    }

    @Test
    void fetchGarminUserId_usesBearerToken() {
        server.expect(requestTo(GarminOAuthService.USER_ID_URL))
                .andExpect(header("Authorization", "Bearer at"))
                .andRespond(withSuccess("{\"userId\":\"g-42\"}", MediaType.APPLICATION_JSON));

        assertThat(service.fetchGarminUserId("at")).isEqualTo("g-42");
    }

    private static User connectedUser(long expiresAt) {
        User user = new User();
        user.setId("u");
        user.setGarminUserId("g-1");
        user.setGarminAccessToken("old-at");
        user.setGarminRefreshToken("old-rt");
        user.setGarminTokenExpiresAt(expiresAt);
        return user;
    }
}
