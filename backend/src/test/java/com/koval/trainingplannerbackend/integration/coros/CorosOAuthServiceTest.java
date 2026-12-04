package com.koval.trainingplannerbackend.integration.coros;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.exceptions.ExternalServiceException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestTemplate;

import java.time.Instant;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class CorosOAuthServiceTest {

    private static final String BASE = "https://open.coros.test";

    private UserRepository userRepository;
    private MockRestServiceServer server;
    private CorosOAuthService service;

    @BeforeEach
    void setUp() {
        userRepository = mock(UserRepository.class);
        RestTemplate restTemplate = new RestTemplate();
        server = MockRestServiceServer.bindTo(restTemplate).build();
        service = new CorosOAuthService(userRepository, restTemplate, BASE, "cid", "csecret",
                "https://app.koval.test/auth/coros/callback");
    }

    @Test
    void exchangeCode_returnsTokensAndOpenId() {
        server.expect(requestTo(BASE + "/oauth2/accesstoken"))
                .andExpect(content().formDataContains(Map.of(
                        "grant_type", "authorization_code", "code", "c", "client_id", "cid", "client_secret", "csecret")))
                .andRespond(withSuccess("""
                        {"access_token":"at","refresh_token":"rt","openId":"open-1","expires_in":2592000}
                        """, MediaType.APPLICATION_JSON));

        CorosOAuthService.CorosTokenResponse tokens = service.exchangeCodeForToken("c");

        assertThat(tokens.accessToken()).isEqualTo("at");
        assertThat(tokens.refreshToken()).isEqualTo("rt");
        assertThat(tokens.openId()).isEqualTo("open-1");
        server.verify();
    }

    @Test
    void exchangeCode_errorResultIsAFailure() {
        server.expect(requestTo(BASE + "/oauth2/accesstoken"))
                .andRespond(withSuccess("{\"result\":\"5001\",\"message\":\"bad code\"}", MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> service.exchangeCodeForToken("c")).isInstanceOf(ExternalServiceException.class);
    }

    @Test
    void ensureValidToken_extensionOnlyRefresh_keepsTokenAndMovesExpiry() {
        User user = user(Instant.now().getEpochSecond() + 60);
        server.expect(requestTo(BASE + "/oauth2/refresh-token"))
                .andExpect(content().formDataContains(Map.of("grant_type", "refresh_token", "refresh_token", "rt")))
                .andRespond(withSuccess("{\"result\":\"0000\",\"message\":\"OK\"}", MediaType.APPLICATION_JSON));

        assertThat(service.ensureValidToken(user)).isEqualTo("at");
        assertThat(user.getCorosTokenExpiresAt())
                .isGreaterThan(Instant.now().plus(CorosOAuthService.DEFAULT_TOKEN_LIFETIME).getEpochSecond() - 60);
        verify(userRepository).save(user);
    }

    @Test
    void ensureValidToken_freshToken_isNotRefreshed() {
        User user = user(Instant.now().plusSeconds(10 * 86400).getEpochSecond());

        assertThat(service.ensureValidToken(user)).isEqualTo("at");
        verify(userRepository, never()).save(user);
    }

    @Test
    void webhookCredentials_mustMatchClientIdAndSecret() {
        assertThat(service.isValidWebhookCredentials("cid", "csecret")).isTrue();
        assertThat(service.isValidWebhookCredentials("cid", "wrong")).isFalse();
        assertThat(service.isValidWebhookCredentials("other", "csecret")).isFalse();
        assertThat(service.isValidWebhookCredentials(null, null)).isFalse();
    }

    private static User user(long expiresAt) {
        User user = new User();
        user.setId("u1");
        user.setCorosOpenId("open-1");
        user.setCorosAccessToken("at");
        user.setCorosRefreshToken("rt");
        user.setCorosTokenExpiresAt(expiresAt);
        return user;
    }
}
