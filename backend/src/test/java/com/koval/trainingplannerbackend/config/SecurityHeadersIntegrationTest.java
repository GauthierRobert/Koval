package com.koval.trainingplannerbackend.config;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import com.koval.trainingplannerbackend.config.logging.RequestContextMdcFilter;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class SecurityHeadersIntegrationTest extends BaseIntegrationTest {

    @Autowired
    private WebApplicationContext context;

    @Autowired
    private RequestContextMdcFilter requestContextMdcFilter;

    private MockMvc mvcWithFilters() {
        return MockMvcBuilders.webAppContextSetup(context)
                .addFilters(requestContextMdcFilter)
                .apply(SecurityMockMvcConfigurers.springSecurity())
                .build();
    }

    @Test
    void apiResponse_carriesSecurityHeaders_andRequestId() throws Exception {
        mvcWithFilters().perform(get("/.well-known/oauth-authorization-server").secure(true)
                        .header("X-Request-Id", "req-abcdef12"))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("X-Frame-Options", "DENY"))
                .andExpect(header().string("Referrer-Policy", "no-referrer"))
                .andExpect(header().string("Content-Security-Policy", SecurityHeaders.API_CSP))
                .andExpect(header().string("Strict-Transport-Security", "max-age=31536000 ; includeSubDomains"))
                .andExpect(header().string("X-Request-Id", "req-abcdef12"));
    }

    @Test
    void oauthToken_overBudget_returns429WithRetryAfter() throws Exception {
        MockMvc mvc = mvcWithFilters();
        // Dedicated address so the shared limiter does not affect other tests.
        String address = "198.51.100.77";
        for (int i = 0; i < 30; i++) {
            mvc.perform(post("/oauth/token").with(r -> { r.setRemoteAddr(address); return r; })
                            .param("grant_type", "refresh_token").param("code", "c").param("redirect_uri", "r")
                            .param("client_id", "id").param("client_secret", "s"))
                    .andExpect(status().isBadRequest());
        }

        mvc.perform(post("/oauth/token").with(r -> { r.setRemoteAddr(address); return r; })
                        .param("grant_type", "refresh_token").param("code", "c").param("redirect_uri", "r")
                        .param("client_id", "id").param("client_secret", "s"))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"))
                .andExpect(jsonPath("$.code").value("RATE_LIMIT_EXCEEDED"));
    }
}
