package com.koval.trainingplannerbackend.auth;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;

/**
 * Issues and verifies tamper-proof OAuth {@code state} values for third-party account-linking flows
 * whose callback reaches the backend unauthenticated.
 *
 * <p>Format: {@code <userId>.<expiryEpochSeconds>.<base64url(HMAC-SHA256)>}. Using a bare userId as
 * state would let anyone call the callback with their own authorization code and a victim's userId,
 * linking the attacker's third-party account to the victim's Koval account.
 */
@Component
public class OAuthStateSigner {

    private static final String HMAC_ALGORITHM = "HmacSHA256";
    private static final Duration DEFAULT_TTL = Duration.ofMinutes(30);
    /** Domain-separation prefix so a state signature can never be confused with a JWT signature. */
    private static final String DOMAIN = "koval-oauth-state:";

    private final byte[] key;

    public OAuthStateSigner(@Value("${jwt.secret}") String secret) {
        this.key = secret.getBytes(StandardCharsets.UTF_8);
    }

    /** Build a signed state for {@code userId}, valid for 30 minutes. */
    public String sign(String userId) {
        long expiry = Instant.now().plus(DEFAULT_TTL).getEpochSecond();
        String payload = userId + "." + expiry;
        return payload + "." + hmac(payload);
    }

    /** Return the userId carried by a valid, unexpired state; empty when tampered, malformed or expired. */
    public Optional<String> verify(String state) {
        if (state == null) return Optional.empty();
        int sigSep = state.lastIndexOf('.');
        if (sigSep <= 0) return Optional.empty();
        int expSep = state.lastIndexOf('.', sigSep - 1);
        if (expSep <= 0) return Optional.empty();

        String payload = state.substring(0, sigSep);
        String signature = state.substring(sigSep + 1);
        byte[] expected = hmac(payload).getBytes(StandardCharsets.US_ASCII);
        if (!MessageDigest.isEqual(expected, signature.getBytes(StandardCharsets.US_ASCII))) {
            return Optional.empty();
        }
        try {
            long expiry = Long.parseLong(state.substring(expSep + 1, sigSep));
            if (Instant.now().getEpochSecond() > expiry) return Optional.empty();
        } catch (NumberFormatException e) {
            return Optional.empty();
        }
        return Optional.of(state.substring(0, expSep));
    }

    private String hmac(String payload) {
        try {
            Mac mac = Mac.getInstance(HMAC_ALGORITHM);
            mac.init(new SecretKeySpec(key, HMAC_ALGORITHM));
            byte[] raw = mac.doFinal((DOMAIN + payload).getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HMAC-SHA256 unavailable", e);
        }
    }
}
