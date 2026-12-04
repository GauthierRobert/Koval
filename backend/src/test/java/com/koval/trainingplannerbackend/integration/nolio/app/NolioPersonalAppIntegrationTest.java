package com.koval.trainingplannerbackend.integration.nolio.app;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.HexFormat;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class NolioPersonalAppIntegrationTest extends BaseIntegrationTest {

    private static final String URL = "/api/integration/nolio/personal-app";
    private static final byte[] PING = "{\"id\":\"evt_1\",\"type\":\"ping\",\"data\":{\"object\":{}}}"
            .getBytes(StandardCharsets.UTF_8);

    @Autowired
    private NolioPersonalAppRepository repository;

    @Test
    void saveAndRead_givenCredentials_neverReturnsSecrets() throws Exception {
        String token = loginAthlete("athlete-1");

        String saved = mockMvc.perform(put(URL).header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"clientId\":\"cid\",\"clientSecret\":\"cs_secret\",\"webhookSecret\":\"whsec_abc\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.configured").value(true))
                .andExpect(jsonPath("$.clientId").value("cid"))
                .andExpect(jsonPath("$.hasWebhookSecret").value(true))
                .andReturn().getResponse().getContentAsString();
        assertTrue(!saved.contains("cs_secret") && !saved.contains("whsec_abc"));

        mockMvc.perform(get(URL).header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.clientId").value("cid"))
                .andExpect(jsonPath("$.webhookPath").isString());
    }

    @Test
    void save_givenNoClientId_returns400() throws Exception {
        String token = loginAthlete("athlete-2");

        mockMvc.perform(put(URL).header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"clientSecret\":\"cs\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void get_givenNoToken_isRejected() throws Exception {
        mockMvc.perform(get(URL)).andExpect(status().is4xxClientError());
    }

    @Test
    void delete_givenSavedApp_removesIt() throws Exception {
        String token = loginAthlete("athlete-3");
        mockMvc.perform(put(URL).header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"clientId\":\"cid\",\"clientSecret\":\"cs\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(delete(URL).header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.configured").value(false));
        assertTrue(repository.findByUserId("athlete-3").isEmpty());
    }

    @Test
    void personalWebhook_givenValidSignature_accepts_otherwiseForbidden() throws Exception {
        String token = loginAthlete("athlete-4");
        mockMvc.perform(put(URL).header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"clientId\":\"cid\",\"clientSecret\":\"cs\",\"webhookSecret\":\"whsec_mine\"}"))
                .andExpect(status().isOk());
        String webhook = "/api/integration/nolio/webhook/" + repository.findByUserId("athlete-4").orElseThrow().getId();

        mockMvc.perform(post(webhook).header("Webhook-Signature", sign("whsec_mine")).content(PING))
                .andExpect(status().isOk());
        mockMvc.perform(post(webhook).header("Webhook-Signature", sign("whsec_other")).content(PING))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/integration/nolio/webhook/napp_unknown")
                        .header("Webhook-Signature", sign("whsec_mine")).content(PING))
                .andExpect(status().isForbidden());
    }

    private static String sign(String secret) throws Exception {
        long t = Instant.now().getEpochSecond();
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        mac.update((t + ".").getBytes(StandardCharsets.UTF_8));
        return "t=" + t + ",v1=" + HexFormat.of().formatHex(mac.doFinal(PING));
    }
}
