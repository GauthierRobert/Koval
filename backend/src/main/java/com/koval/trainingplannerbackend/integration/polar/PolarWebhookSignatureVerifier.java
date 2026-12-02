package com.koval.trainingplannerbackend.integration.polar;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Locale;

/**
 * Verifies the {@code Polar-Webhook-Signature} header: a hex-encoded HMAC-SHA256 of the raw
 * request body keyed with the {@code signature_secret_key} Polar returns when the webhook is
 * created ({@code polar.webhook-secret}).
 */
@Component
public class PolarWebhookSignatureVerifier {

    private static final String HMAC_ALGORITHM = "HmacSHA256";

    private final byte[] secret;

    public PolarWebhookSignatureVerifier(@Value("${polar.webhook-secret:}") String secret) {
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
        byte[] expected = sign(rawBody).getBytes(StandardCharsets.US_ASCII);
        byte[] received = signatureHeader.trim().toLowerCase(Locale.ROOT).getBytes(StandardCharsets.US_ASCII);
        return MessageDigest.isEqual(expected, received);
    }

    /** Lower-case hex HMAC-SHA256 of {@code body}. Requires a configured secret. */
    String sign(byte[] body) {
        try {
            Mac mac = Mac.getInstance(HMAC_ALGORITHM);
            mac.init(new SecretKeySpec(secret, HMAC_ALGORITHM));
            return HexFormat.of().formatHex(mac.doFinal(body == null ? new byte[0] : body));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HMAC-SHA256 unavailable", e);
        }
    }
}
