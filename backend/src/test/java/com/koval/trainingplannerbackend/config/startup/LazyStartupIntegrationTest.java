package com.koval.trainingplannerbackend.config.startup;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import com.koval.trainingplannerbackend.auth.JwtService;
import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.club.feed.ClubFeedSseBroadcaster;
import com.koval.trainingplannerbackend.oauth.OAuthService;
import io.modelcontextprotocol.server.McpSyncServer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.config.ConfigurableListableBeanFactory;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Prod starts the context with {@code spring.main.lazy-initialization=true}: the app must still
 * serve requests, and its scheduled beans are created after ready (inline in tests).
 */
@TestPropertySource(properties = "spring.main.lazy-initialization=true")
class LazyStartupIntegrationTest extends BaseIntegrationTest {

    @Autowired
    private ConfigurableListableBeanFactory beanFactory;
    @Autowired
    private OAuthService oAuthService;
    @Autowired
    private UserService userService;
    @Autowired
    private JwtService jwtService;

    @Test
    void lazyContext_createsScheduledBeansAfterReadyAndServesRequests() throws Exception {
        String scheduledBean = beanFactory.getBeanNamesForType(ClubFeedSseBroadcaster.class)[0];
        assertThat(beanFactory.getBeanDefinition(scheduledBean).isLazyInit()).isTrue();
        assertThat(beanFactory.containsBeanDefinition(LazyInitializationTuning.BOOT_SCHEDULED_FILTER)).isFalse();
        assertThat(beanFactory.containsSingleton(scheduledBean)).isTrue();
        // Spring Data registers repositories as explicitly eager; the lazy context makes them lazy.
        assertThat(beanFactory.getBeanDefinition("raceRepository").isLazyInit()).isTrue();

        String token = loginUser("lazy-user", "Lazy", "ATHLETE");
        mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk());
    }

    /** Nothing injects the MCP server, yet it must exist: creating it wires the transport's sessions. */
    @Test
    void lazyContext_servesMcpInitialize() throws Exception {
        assertThat(beanFactory.getBeanNamesForType(McpSyncServer.class))
                .allSatisfy(name -> assertThat(beanFactory.containsSingleton(name)).isTrue());

        loginUser("lazy-mcp-user", "Lazy MCP", "ATHLETE");
        var client = oAuthService.registerClient("Claude", java.util.List.of("https://claude.ai/api/mcp/auth_callback"));
        String token = jwtService.issueMcpToken(userService.getUserById("lazy-mcp-user"), client.clientId());

        mockMvc.perform(post("/mcp/sse")
                        .servletPath("/mcp/sse") // as in Tomcat; the JWT filter scopes MCP tokens by it
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .accept(MediaType.APPLICATION_JSON, MediaType.TEXT_EVENT_STREAM)
                        .content("""
                                {"jsonrpc": "2.0", "id": 0, "method": "initialize", "params": {
                                  "protocolVersion": "2025-11-25", "capabilities": {},
                                  "clientInfo": {"name": "test", "version": "1"}}}
                                """))
                .andExpect(status().isOk())
                .andExpect(header().exists("Mcp-Session-Id"));
    }
}
