package com.koval.trainingplannerbackend.integration.suunto;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;

/**
 * Verifies the {@code X-HMAC-SHA256-Signature} header Suunto attaches to workout notifications:
 * an HMAC-SHA256 of the raw request body keyed with the notification secret configured in the
 * Suunto API zone app profile ({@code suunto.webhook-secret}). The digest is accepted hex- or
 * Base64-encoded, since the API zone does not pin the encoding down.
 */
@Component
public class SuuntoWebhookSignatureVerifier {

    public static final String SIGNATURE_HEADER = "X-HMAC-SHA256-Signature";
    private static final String HMAC_ALGORITHM = "HmacSHA256";

    private final byte[] secret;

    public SuuntoWebhookSignatureVerifier(@Value("${suunto.webhook-secret:}") String secret) {
        this.secret = secret == null || secret.isBlank() ? null : secret.getBytes(StandardCharsets.UTF_8);
    }

    public boolean isConfigured() {
        return secret != null;
    }

    /** Constant-time comparison; false when unconfigured, header missing or signature wrong. */
    public boolean isValid(byte[] rawBody, String signatureHeader) {
        if (secret == null || signatureHeader == null || signatureHeader.isBlank()) {
            return false;
        }
        byte[] digest = hmac(rawBody);
        String received = signatureHeader.trim();
        if (received.regionMatches(true, 0, "sha256=", 0, 7)) {
            received = received.substring(7);
        }
        byte[] hex = HexFormat.of().formatHex(digest).getBytes(StandardCharsets.US_ASCII);
        byte[] base64 = Base64.getEncoder().encodeToString(digest).getBytes(StandardCharsets.US_ASCII);
        boolean hexMatch = MessageDigest.isEqual(hex,
                received.toLowerCase(Locale.ROOT).getBytes(StandardCharsets.US_ASCII));
        boolean base64Match = MessageDigest.isEqual(base64, received.getBytes(StandardCharsets.US_ASCII));
        return hexMatch | base64Match;
    }

    /** Lower-case hex HMAC-SHA256 of {@code body}. Requires a configured secret. */
    String sign(byte[] body) {
        return HexFormat.of().formatHex(hmac(body));
    }

    private byte[] hmac(byte[] body) {
        try {
            Mac mac = Mac.getInstance(HMAC_ALGORITHM);
            mac.init(new SecretKeySpec(secret, HMAC_ALGORITHM));
            return mac.doFinal(body == null ? new byte[0] : body);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HMAC-SHA256 unavailable", e);
        }
    }
}
