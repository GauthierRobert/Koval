package com.koval.trainingplannerbackend.auth;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;

/**
 * Authenticates {@code Authorization: Bearer} JWTs. Beyond signature and expiry, a token is only
 * accepted when:
 * <ul>
 *   <li>its user still exists and its {@code tv} claim matches the user's current token version
 *       (bumping the version signs the user out everywhere);</li>
 *   <li>for MCP tokens ({@code scope=mcp}): the request targets the MCP endpoint and the issuing
 *       OAuth client has not been deleted.</li>
 * </ul>
 * The granted role comes from the database, not from the token.
 */
@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(JwtAuthenticationFilter.class);

    private final JwtService jwtService;
    private final AuthPrincipalService principalService;

    public JwtAuthenticationFilter(JwtService jwtService, AuthPrincipalService principalService) {
        this.jwtService = jwtService;
        this.principalService = principalService;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String authHeader = request.getHeader("Authorization");

        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            try {
                authenticate(authHeader.substring(7), request.getServletPath());
            } catch (JwtException | IllegalArgumentException e) {
                log.warn("Invalid JWT token: {}", e.getMessage());
                SecurityContextHolder.clearContext();
            }
        }

        filterChain.doFilter(request, response);
    }

    private void authenticate(String token, String path) {
        Claims claims = jwtService.parse(token);
        String userId = claims.getSubject();

        boolean mcpToken = JwtService.SCOPE_MCP.equals(claims.get(JwtService.CLAIM_SCOPE, String.class));
        if (mcpToken) {
            if (path == null || !path.startsWith("/mcp")) {
                log.debug("MCP-scoped token rejected outside the MCP endpoint ({})", path);
                return;
            }
            if (!principalService.clientExists(claims.get(JwtService.CLAIM_CLIENT_ID, String.class))) {
                log.debug("MCP token rejected: OAuth client was deleted");
                return;
            }
        }

        Integer tokenVersion = claims.get(JwtService.CLAIM_TOKEN_VERSION, Integer.class);
        principalService.findPrincipal(userId)
                .filter(p -> p.tokenVersion() == (tokenVersion != null ? tokenVersion : 0))
                .ifPresentOrElse(p -> {
                    var authorities = List.of(new SimpleGrantedAuthority("ROLE_" + p.role().name()));
                    SecurityContextHolder.getContext().setAuthentication(
                            new UsernamePasswordAuthenticationToken(userId, null, authorities));
                }, () -> log.debug("JWT rejected: user missing or token revoked"));
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getServletPath();
        return path.startsWith("/api/auth/strava")
                || path.startsWith("/api/auth/google")
                || path.equals("/api/auth/polar")
                || path.equals("/api/auth/polar/callback");
    }
}
