package com.koval.trainingplannerbackend.oauth;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

import java.net.URI;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * MCP clients identified by a Client ID Metadata Document (client_id = https URL of its metadata):
 * no registration, public client (PKCE, no secret), revocable per user like a registered client.
 */
class ClientMetadataDocumentFlowIntegrationTest extends BaseIntegrationTest {

    private static final String CLIENT_ID = "https://client.example/oauth/metadata.json";
    private static final String REDIRECT_URI = "https://client.example/callback";
    private static final String VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    private static final String CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

    @MockitoBean
    private ClientMetadataDocumentFetcher fetcher;

    @Autowired
    private OAuthService oAuthService;

    private String userToken;

    @BeforeEach
    void setUp() throws Exception {
        userToken = loginAthlete("cimd-user");
        when(fetcher.fetch(any(URI.class))).thenReturn("""
                {"client_id": "%s", "client_name": "Example Client",
                 "redirect_uris": ["%s"], "token_endpoint_auth_method": "none"}
                """.formatted(CLIENT_ID, REDIRECT_URI));
    }

    @Test
    void metadata_advertisesClientIdMetadataDocuments() throws Exception {
        mockMvc.perform(get("/.well-known/oauth-authorization-server"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.client_id_metadata_document_supported").value(true))
                .andExpect(jsonPath("$.token_endpoint_auth_methods_supported[1]").value("none"));
    }

    @Test
    void clientInfo_returnsNameFromDocument() throws Exception {
        mockMvc.perform(get("/oauth/client-info").param("client_id", CLIENT_ID))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.clientName").value("Example Client"));
    }

    @Test
    void fullFlow_withoutSecret_issuesMcpTokenRevocableFromConnectedApps() throws Exception {
        String code = codeFrom(approve(REDIRECT_URI));
        MvcResult result = exchange(code, CLIENT_ID).andExpect(status().isOk()).andReturn();
        String accessToken = objectMapper.readTree(result.getResponse().getContentAsString())
                .get("access_token").asText();

        mockMvc.perform(post("/mcp/sse").servletPath("/mcp/sse")
                        .header("Authorization", bearer(accessToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .accept(MediaType.APPLICATION_JSON, MediaType.TEXT_EVENT_STREAM)
                        .content("""
                                {"jsonrpc": "2.0", "id": 0, "method": "initialize", "params": {
                                  "protocolVersion": "2025-11-25", "capabilities": {},
                                  "clientInfo": {"name": "test", "version": "1"}}}
                                """))
                .andExpect(status().isOk());

        var grants = oAuthService.listClients("cimd-user");
        assertThat(grants).singleElement().satisfies(g -> assertThat(g.clientName()).isEqualTo("Example Client"));

        oAuthService.deleteClient(grants.getFirst().id(), "cimd-user");
        mockMvc.perform(post("/mcp/sse").servletPath("/mcp/sse").header("Authorization", bearer(accessToken)))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void secondConsent_reusesTheUsersGrant() throws Exception {
        approve(REDIRECT_URI);
        approve(REDIRECT_URI);

        assertThat(oAuthService.listClients("cimd-user")).hasSize(1);
    }

    @Test
    void consent_redirectUriNotInDocument_returns400() throws Exception {
        mockMvc.perform(post("/oauth/authorize/consent")
                        .header("Authorization", bearer(userToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(consentBody("https://evil.example/cb")))
                .andExpect(status().isBadRequest());
    }

    @Test
    void token_codeIssuedToAnotherClient_isRejected() throws Exception {
        String code = codeFrom(approve(REDIRECT_URI));

        exchange(code, "https://other.example/oauth/metadata.json")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("invalid_grant"));
    }

    @Test
    void grantId_cannotBeUsedAsRegisteredClient() throws Exception {
        approve(REDIRECT_URI);
        String grantId = mongoTemplate.findAll(OAuthClient.class).getFirst().getClientId();

        mockMvc.perform(get("/oauth/client-info").param("client_id", grantId))
                .andExpect(status().isNotFound());
    }

    private String approve(String redirectUri) throws Exception {
        MvcResult result = mockMvc.perform(post("/oauth/authorize/consent")
                        .header("Authorization", bearer(userToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(consentBody(redirectUri)))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).get("redirectUrl").asText();
    }

    private static String consentBody(String redirectUri) {
        return """
                {"client_id": "%s", "redirect_uri": "%s", "response_type": "code",
                 "code_challenge": "%s", "code_challenge_method": "S256"}
                """.formatted(CLIENT_ID, redirectUri, CHALLENGE);
    }

    private static String codeFrom(String redirectUrl) {
        String query = redirectUrl.substring(redirectUrl.indexOf('?') + 1);
        for (String pair : query.split("&")) {
            if (pair.startsWith("code=")) return pair.substring("code=".length());
        }
        throw new AssertionError("No code in " + redirectUrl);
    }

    private ResultActions exchange(String code, String clientId) throws Exception {
        return mockMvc.perform(post("/oauth/token")
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .param("grant_type", "authorization_code")
                .param("code", code)
                .param("redirect_uri", REDIRECT_URI)
                .param("client_id", clientId)
                .param("code_verifier", VERIFIER));
    }
}
