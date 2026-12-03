package com.koval.trainingplannerbackend.oauth;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * MCP OAuth consent + token exchange:
 * - consent approval is a POST authenticated by the Bearer header (no JWT in URLs)
 * - authorization codes are single-use, including under concurrent redemption
 */
class OAuthConsentFlowIntegrationTest extends BaseIntegrationTest {

    private static final String REDIRECT_URI = "https://claude.ai/api/mcp/auth_callback";
    private static final String VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    /** base64url(SHA-256(VERIFIER)), RFC 7636 appendix B. */
    private static final String CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

    @Autowired
    private OAuthService oAuthService;

    private String userToken;
    private OAuthService.ClientRegistrationResult client;

    @BeforeEach
    void setUp() throws Exception {
        userToken = loginAthlete("oauth-user");
        client = oAuthService.registerClient("Claude", List.of(REDIRECT_URI));
    }

    @Test
    void approveConsent_withBearer_returnsRedirectUrlWithCodeAndState() throws Exception {
        String redirectUrl = approve(userToken, "xyz");

        assertThat(redirectUrl).startsWith(REDIRECT_URI + "?code=").endsWith("&state=xyz");
    }

    @Test
    void approveConsent_withoutBearer_returns401() throws Exception {
        mockMvc.perform(post("/oauth/authorize/consent")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(consentBody("xyz")))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void approveConsent_unregisteredRedirectUri_returns400() throws Exception {
        mockMvc.perform(post("/oauth/authorize/consent")
                        .header("Authorization", bearer(userToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"client_id": "%s", "redirect_uri": "https://evil.example/cb", "response_type": "code"}
                                """.formatted(client.clientId())))
                .andExpect(status().isBadRequest());
    }

    @Test
    void authorize_tokenQueryParam_isIgnoredAndRedirectsToConsentPage() throws Exception {
        mockMvc.perform(get("/oauth/authorize")
                        .param("client_id", client.clientId())
                        .param("redirect_uri", REDIRECT_URI)
                        .param("response_type", "code")
                        .param("token", userToken))
                .andExpect(status().isFound())
                .andExpect(header().string("Location", startsWith("http://localhost:4200/oauth/authorize?")));
    }

    @Test
    void exchangeCode_secondRedemption_isRejected() throws Exception {
        String code = codeFrom(approve(userToken, null));

        exchange(code).andExpect(status().isOk()).andExpect(jsonPath("$.access_token").isNotEmpty());
        exchange(code).andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("invalid_grant"));
    }

    @Test
    void exchangeCode_concurrentRedemptions_onlyOneSucceeds() throws Exception {
        String code = oAuthService.authorize(client.clientId(), REDIRECT_URI, CHALLENGE, "S256", "oauth-user");
        int attempts = 8;
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Boolean>> results = new ArrayList<>();
        try (ExecutorService executor = Executors.newFixedThreadPool(attempts)) {
            Callable<Boolean> redeem = () -> {
                start.await();
                try {
                    oAuthService.exchangeCode(code, REDIRECT_URI, client.clientId(), client.clientSecret(), VERIFIER);
                    return true;
                } catch (IllegalArgumentException e) {
                    return false;
                }
            };
            for (int i = 0; i < attempts; i++) {
                results.add(executor.submit(redeem));
            }
            start.countDown();
            int successes = 0;
            for (Future<Boolean> f : results) {
                if (f.get(30, TimeUnit.SECONDS)) successes++;
            }
            assertThat(successes).isEqualTo(1);
        }
    }

    @Test
    void approveConsent_withoutPkce_returns400() throws Exception {
        mockMvc.perform(post("/oauth/authorize/consent")
                        .header("Authorization", bearer(userToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"client_id": "%s", "redirect_uri": "%s", "response_type": "code"}
                                """.formatted(client.clientId(), REDIRECT_URI)))
                .andExpect(status().isBadRequest());
    }

    @Test
    void register_javascriptRedirectUri_isRejected() throws Exception {
        mockMvc.perform(post("/oauth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"client_name": "Claude", "redirect_uris": ["javascript:alert(document.domain)//"]}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("invalid_redirect_uri"));
    }

    @Test
    void mcpToken_isRejectedOnRestApi() throws Exception {
        String code = codeFrom(approve(userToken, null));
        MvcResult tokenResult = exchange(code).andExpect(status().isOk()).andReturn();
        String accessToken = objectMapper.readTree(tokenResult.getResponse().getContentAsString())
                .get("access_token").asText();

        mockMvc.perform(get("/api/auth/me").header("Authorization", bearer(accessToken)))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void mcpToken_isRevokedWhenClientDeleted() throws Exception {
        String code = codeFrom(approve(userToken, null));
        MvcResult tokenResult = exchange(code).andExpect(status().isOk()).andReturn();
        String accessToken = objectMapper.readTree(tokenResult.getResponse().getContentAsString())
                .get("access_token").asText();
        String clientDocId = oAuthService.listClients("oauth-user").getFirst().id();

        oAuthService.deleteClient(clientDocId, "oauth-user");

        mockMvc.perform(post("/mcp/sse").header("Authorization", bearer(accessToken)))
                .andExpect(status().isUnauthorized());
    }

    private String approve(String token, String state) throws Exception {
        MvcResult result = mockMvc.perform(post("/oauth/authorize/consent")
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(consentBody(state)))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).get("redirectUrl").asText();
    }

    private String consentBody(String state) {
        return """
                {"client_id": "%s", "redirect_uri": "%s", "response_type": "code",
                 "code_challenge": "%s", "code_challenge_method": "S256"%s}
                """.formatted(client.clientId(), REDIRECT_URI, CHALLENGE,
                state != null ? ", \"state\": \"" + state + "\"" : "");
    }

    private static String codeFrom(String redirectUrl) {
        String query = redirectUrl.substring(redirectUrl.indexOf('?') + 1);
        for (String pair : query.split("&")) {
            if (pair.startsWith("code=")) return pair.substring("code=".length());
        }
        throw new AssertionError("No code in " + redirectUrl);
    }

    private org.springframework.test.web.servlet.ResultActions exchange(String code) throws Exception {
        return mockMvc.perform(post("/oauth/token")
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .param("grant_type", "authorization_code")
                .param("code", code)
                .param("redirect_uri", REDIRECT_URI)
                .param("client_id", client.clientId())
                .param("client_secret", client.clientSecret())
                .param("code_verifier", VERIFIER));
    }
}
