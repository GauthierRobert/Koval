package com.koval.trainingplannerbackend.integration.wahoo;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.integration.oauth.OAuthTokenRefresher;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestTemplate;

import java.time.Instant;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withNoContent;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class WahooOAuthServiceTest {

    private static final String BASE = "https://api.wahoo.test";

    private UserRepository userRepository;
    private MockRestServiceServer server;
    private WahooOAuthService service;

    @BeforeEach
    void setUp() {
        userRepository = mock(UserRepository.class);
        RestTemplate restTemplate = new RestTemplate();
        server = MockRestServiceServer.bindTo(restTemplate).build();
        service = new WahooOAuthService(new OAuthTokenRefresher(userRepository), restTemplate, BASE, "cid", "csecret",
                "https://app.koval.test/auth/wahoo/callback", "hook-token");
    }

    @Test
    void authorizationUrl_requestsScopesAndCarriesState() {
        String url = service.getAuthorizationUrl("signed-state");

        assertThat(url).startsWith(BASE + "/oauth/authorize?")
                .contains("client_id=cid", "response_type=code", "state=signed-state",
                        "scope=user_read%20workouts_read%20workouts_write%20plans_read%20plans_write%20offline_data");
    }

    @Test
    void exchangeCode_returnsTokens() {
        server.expect(requestTo(BASE + "/oauth/token"))
                .andExpect(content().formDataContains(Map.of(
                        "grant_type", "authorization_code", "code", "c", "client_id", "cid", "client_secret", "csecret")))
                .andRespond(withSuccess("""
                        {"access_token":"at","refresh_token":"rt","expires_in":7200,"token_type":"Bearer"}
                        """, MediaType.APPLICATION_JSON));

        WahooOAuthService.WahooTokenResponse tokens = service.exchangeCodeForToken("c");

        assertThat(tokens.accessToken()).isEqualTo("at");
        assertThat(tokens.refreshToken()).isEqualTo("rt");
        assertThat(tokens.expiresAt()).isBetween(Instant.now().getEpochSecond() + 7100, Instant.now().getEpochSecond() + 7300);
        server.verify();
    }

    @Test
    void ensureValidToken_expiringToken_rotatesBothTokens() {
        User user = user(Instant.now().getEpochSecond() + 60);
        server.expect(requestTo(BASE + "/oauth/token"))
                .andExpect(content().formDataContains(Map.of("grant_type", "refresh_token", "refresh_token", "rt")))
                .andRespond(withSuccess("{\"access_token\":\"at2\",\"refresh_token\":\"rt2\",\"expires_in\":7200}",
                        MediaType.APPLICATION_JSON));

        assertThat(service.ensureValidToken(user)).isEqualTo("at2");
        assertThat(user.getWahooRefreshToken()).isEqualTo("rt2");
        verify(userRepository).save(user);
    }

    @Test
    void ensureValidToken_freshToken_isNotRefreshed() {
        User user = user(Instant.now().plusSeconds(3600).getEpochSecond());

        assertThat(service.ensureValidToken(user)).isEqualTo("at");
        verify(userRepository, never()).save(user);
    }

    @Test
    void deauthorize_deletesPermissionsWithBearerToken() {
        server.expect(requestTo(BASE + "/v1/permissions"))
                .andExpect(method(HttpMethod.DELETE))
                .andExpect(header("Authorization", "Bearer at"))
                .andRespond(withNoContent());

        service.deauthorize("at");

        server.verify();
    }

    @Test
    void webhookToken_mustMatchConfiguredToken() {
        assertThat(service.isValidWebhookToken("hook-token")).isTrue();
        assertThat(service.isValidWebhookToken("other")).isFalse();
        assertThat(service.isValidWebhookToken(null)).isFalse();
    }

    @Test
    void webhookToken_notConfigured_rejectsEverything() {
        WahooOAuthService unconfigured = new WahooOAuthService(new OAuthTokenRefresher(userRepository),
                new RestTemplate(), BASE, "cid", "csecret", "https://app.koval.test/cb", "");

        assertThat(unconfigured.isValidWebhookToken("")).isFalse();
    }

    private static User user(long expiresAt) {
        User user = new User();
        user.setId("u1");
        user.setWahooUserId("60462");
        user.setWahooAccessToken("at");
        user.setWahooRefreshToken("rt");
        user.setWahooTokenExpiresAt(expiresAt);
        return user;
    }
}
