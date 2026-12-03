package com.koval.trainingplannerbackend.auth;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtParser;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;

/**
 * The single place that mints and parses Koval JWTs, for web/mobile sessions and for MCP OAuth
 * access tokens alike.
 *
 * <p>Claims: {@code sub} = userId, {@code tv} = the user's {@code tokenVersion} at issue time (bump
 * it to revoke), {@code name} for display. MCP tokens additionally carry {@code scope=mcp} and the
 * issuing OAuth {@code cid}; the auth filter confines them to the MCP endpoint and rejects them once
 * the client is deleted. The {@code role} claim is informational only: authorities are resolved
 * from the database on each request (see {@link AuthPrincipalService}), so role changes apply at
 * once and a stale token cannot keep a role the user no longer has.
 */
@Service
public class JwtService {

    public static final String CLAIM_TOKEN_VERSION = "tv";
    public static final String CLAIM_SCOPE = "scope";
    public static final String CLAIM_CLIENT_ID = "cid";
    public static final String SCOPE_MCP = "mcp";

    private final SecretKey key;
    private final JwtParser parser;
    private final long expirationMs;

    public JwtService(@Value("${jwt.secret}") String secret,
                      @Value("${jwt.expiration:86400000}") long expirationMs) {
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.parser = Jwts.parser().verifyWith(key).build();
        this.expirationMs = expirationMs;
    }

    /** Session token for the web and mobile apps. */
    public String issueSessionToken(User user) {
        return builder(user).compact();
    }

    /** Access token for an MCP client authorized through the OAuth flow. */
    public String issueMcpToken(User user, String clientId) {
        return builder(user)
                .claim(CLAIM_SCOPE, SCOPE_MCP)
                .claim(CLAIM_CLIENT_ID, clientId)
                .compact();
    }

    /** Lifetime of issued tokens, in seconds (for {@code expires_in}). */
    public long expiresInSeconds() {
        return expirationMs / 1000;
    }

    /** Verify signature and expiry. Throws {@link io.jsonwebtoken.JwtException} when invalid. */
    public Claims parse(String token) {
        return parser.parseSignedClaims(token).getPayload();
    }

    private io.jsonwebtoken.JwtBuilder builder(User user) {
        long now = System.currentTimeMillis();
        return Jwts.builder()
                .subject(user.getId())
                .claim("role", user.getRole().name())
                .claim("name", user.getDisplayName())
                .claim(CLAIM_TOKEN_VERSION, user.getTokenVersion())
                .issuedAt(new Date(now))
                .expiration(new Date(now + expirationMs))
                .signWith(key);
    }
}
