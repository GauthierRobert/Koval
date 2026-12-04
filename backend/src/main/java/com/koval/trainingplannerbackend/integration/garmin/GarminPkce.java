package com.koval.trainingplannerbackend.integration.garmin;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Base64;

/**
 * Stateless PKCE (RFC 7636, S256) for the Garmin OAuth 2.0 flow.
 *
 * <p>The {@code code_verifier} is {@code base64url(HMAC-SHA256(clientSecret, "garmin-pkce:" + state))}:
 * 43 characters from the unreserved set, unique per (signed, expiring) state, and impossible to
 * compute without the server-side client secret. Deriving it means no verifier has to be stored
 * between the authorize and callback requests.
 */
final class GarminPkce {

    private static final String HMAC_ALGORITHM = "HmacSHA256";
    private static final String DOMAIN = "garmin-pkce:";
    private static final Base64.Encoder BASE64URL = Base64.getUrlEncoder().withoutPadding();

    private final byte[] key;

    GarminPkce(String secret) {
        this.key = (secret == null ? "" : secret).getBytes(StandardCharsets.UTF_8);
    }

    String verifierFor(String state) {
        if (key.length == 0) throw new IllegalStateException("Garmin client secret is not configured");
        try {
            Mac mac = Mac.getInstance(HMAC_ALGORITHM);
            mac.init(new SecretKeySpec(key, HMAC_ALGORITHM));
            return BASE64URL.encodeToString(mac.doFinal((DOMAIN + state).getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HMAC-SHA256 unavailable", e);
        }
    }

    String challengeFor(String state) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(verifierFor(state).getBytes(StandardCharsets.US_ASCII));
            return BASE64URL.encodeToString(digest);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }
}
