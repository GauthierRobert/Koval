package com.koval.trainingplannerbackend.auth;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class JwtAuthenticationFilterTest {

    private static final String SECRET = "test-secret-key-that-is-long-enough-for-hs256-signing";

    private JwtService jwtService;
    private AuthPrincipalService principals;
    private JwtAuthenticationFilter filter;

    @BeforeEach
    void setUp() {
        jwtService = new JwtService(SECRET, 3_600_000);
        principals = mock(AuthPrincipalService.class);
        filter = new JwtAuthenticationFilter(jwtService, principals);
    }

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    private static User user(String id, UserRole role, int tokenVersion) {
        User u = new User();
        u.setId(id);
        u.setRole(role);
        u.setTokenVersion(tokenVersion);
        return u;
    }

    private Authentication run(String token, String path) throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", path);
        request.setServletPath(path);
        request.addHeader("Authorization", "Bearer " + token);
        filter.doFilter(request, new MockHttpServletResponse(), new MockFilterChain());
        return SecurityContextHolder.getContext().getAuthentication();
    }

    @Test
    void sessionToken_authenticatesWithRoleFromDatabase() throws Exception {
        String token = jwtService.issueSessionToken(user("u1", UserRole.ATHLETE, 0));
        when(principals.findPrincipal("u1")).thenReturn(Optional.of(
                new AuthPrincipalService.Principal(UserRole.COACH, 0)));

        Authentication auth = run(token, "/api/auth/me");

        assertThat(auth).isNotNull();
        assertThat(auth.getPrincipal()).isEqualTo("u1");
        assertThat(auth.getAuthorities()).extracting(Object::toString).containsExactly("ROLE_COACH");
    }

    @Test
    void revokedToken_isRejected() throws Exception {
        String token = jwtService.issueSessionToken(user("u1", UserRole.ATHLETE, 0));
        when(principals.findPrincipal("u1")).thenReturn(Optional.of(
                new AuthPrincipalService.Principal(UserRole.ATHLETE, 1)));

        assertThat(run(token, "/api/auth/me")).isNull();
    }

    @Test
    void deletedUser_isRejected() throws Exception {
        String token = jwtService.issueSessionToken(user("gone", UserRole.ATHLETE, 0));
        when(principals.findPrincipal("gone")).thenReturn(Optional.empty());

        assertThat(run(token, "/api/auth/me")).isNull();
    }

    @Test
    void mcpToken_onlyAcceptedOnMcpEndpoint() throws Exception {
        String token = jwtService.issueMcpToken(user("u1", UserRole.ATHLETE, 0), "client-1");
        when(principals.findPrincipal("u1")).thenReturn(Optional.of(
                new AuthPrincipalService.Principal(UserRole.ATHLETE, 0)));
        when(principals.clientExists("client-1")).thenReturn(true);

        assertThat(run(token, "/api/trainings")).isNull();
        assertThat(run(token, "/mcp/sse")).isNotNull();
    }

    @Test
    void mcpToken_ofDeletedClient_isRejected() throws Exception {
        String token = jwtService.issueMcpToken(user("u1", UserRole.ATHLETE, 0), "client-1");
        when(principals.findPrincipal("u1")).thenReturn(Optional.of(
                new AuthPrincipalService.Principal(UserRole.ATHLETE, 0)));
        when(principals.clientExists("client-1")).thenReturn(false);

        assertThat(run(token, "/mcp/sse")).isNull();
    }

    @Test
    void tamperedToken_isRejected() throws Exception {
        String token = new JwtService("another-secret-key-that-is-long-enough-for-hs256", 3_600_000)
                .issueSessionToken(user("u1", UserRole.COACH, 0));

        assertThat(run(token, "/api/auth/me")).isNull();
    }
}
