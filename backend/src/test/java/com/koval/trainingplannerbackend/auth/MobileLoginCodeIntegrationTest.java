package com.koval.trainingplannerbackend.auth;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import java.time.Instant;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class MobileLoginCodeIntegrationTest extends BaseIntegrationTest {

    @Autowired
    private MobileLoginCodeService codeService;

    @Test
    @DisplayName("A mobile login code exchanges for a JWT exactly once")
    void exchange_validCode_returnsTokenOnce() throws Exception {
        loginAthlete("mobile-user");
        String code = codeService.issue("mobile-user");

        exchange(code)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(jsonPath("$.user.id").value("mobile-user"));
        exchange(code).andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("Unknown, blank and expired codes are rejected")
    void exchange_invalidOrExpiredCode_returns401() throws Exception {
        loginAthlete("mobile-user");
        exchange("not-a-real-code").andExpect(status().isUnauthorized());
        exchange("").andExpect(status().isUnauthorized());

        String code = codeService.issue("mobile-user");
        mongoTemplate.updateMulti(new Query(Criteria.where("userId").is("mobile-user")),
                Update.update("expiresAt", Instant.now().minusSeconds(1)), MobileLoginCode.class);
        exchange(code).andExpect(status().isUnauthorized());
    }

    private ResultActions exchange(String code) throws Exception {
        return mockMvc.perform(post("/api/auth/mobile/exchange")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\": \"" + code + "\"}"));
    }
}
