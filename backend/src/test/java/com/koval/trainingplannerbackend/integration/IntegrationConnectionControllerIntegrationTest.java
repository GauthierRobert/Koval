package com.koval.trainingplannerbackend.integration;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import com.koval.trainingplannerbackend.auth.IntegrationProvider;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import static org.junit.jupiter.api.Assertions.assertNull;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** {@code DELETE /api/integration/{provider}} and its deprecated per-provider aliases. */
class IntegrationConnectionControllerIntegrationTest extends BaseIntegrationTest {

    @Autowired private UserRepository userRepository;

    private void connect(String userId, IntegrationProvider provider) {
        User user = userRepository.findById(userId).orElseThrow();
        user.updateConnectedAccount(provider, account -> {
            account.setExternalId(provider.slug() + "-" + userId);
            account.setAccessToken("at");
            account.setAutoSync(true);
        });
        userRepository.save(user);
    }

    @Test
    void disconnect_givenConnectedProvider_clearsItAndReturnsTheUser() throws Exception {
        String token = loginAthlete("athlete-1");
        connect("athlete-1", IntegrationProvider.POLAR);
        connect("athlete-1", IntegrationProvider.SUUNTO);

        mockMvc.perform(delete("/api/integration/polar").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.linkedAccounts.polar").value(false))
                .andExpect(jsonPath("$.linkedAccounts.suunto").value(true));

        assertNull(userRepository.findById("athlete-1").orElseThrow().connectedAccount(IntegrationProvider.POLAR));
    }

    @Test
    void disconnect_isCaseInsensitive_andWorksForZwift() throws Exception {
        String token = loginAthlete("athlete-2");
        connect("athlete-2", IntegrationProvider.ZWIFT);

        mockMvc.perform(delete("/api/integration/Zwift").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.linkedAccounts.zwift").value(false))
                .andExpect(jsonPath("$.zwiftAutoSyncWorkouts").value(false));
    }

    @Test
    void deprecatedAlias_delegatesToTheSameDisconnect() throws Exception {
        String token = loginAthlete("athlete-3");
        connect("athlete-3", IntegrationProvider.SUUNTO);

        mockMvc.perform(delete("/api/auth/link/suunto").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.linkedAccounts.suunto").value(false));
    }

    @Test
    void disconnect_givenUnknownProvider_returns404() throws Exception {
        String token = loginAthlete("athlete-4");

        mockMvc.perform(delete("/api/integration/myspace").header("Authorization", bearer(token)))
                .andExpect(status().isNotFound());
    }

    @Test
    void disconnect_withoutToken_isRejected() throws Exception {
        mockMvc.perform(delete("/api/integration/polar"))
                .andExpect(status().is4xxClientError());
    }
}
