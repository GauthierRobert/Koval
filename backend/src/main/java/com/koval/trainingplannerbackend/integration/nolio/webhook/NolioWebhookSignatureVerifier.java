package com.koval.trainingplannerbackend.integration.nolio.webhook;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Clock;
import java.util.HexFormat;

/**
 * Verifies the {@code Webhook-Signature: t=<unix seconds>,v1=<hex>} header of Nolio API v2
 * webhooks: HMAC-SHA256 of {@code "<t>.<raw body>"} keyed with the app's {@code whsec_...}
 * signing secret, with a timestamp tolerance against replays. An unconfigured secret
 * rejects everything rather than accepting everything. The configured secret is Koval's
 * shared app's; {@link #verify(String, byte[], String)} checks a user's own app.
 */
@Component
public class NolioWebhookSignatureVerifier {

    static final long TOLERANCE_SECONDS = 300;

    private final byte[] secret;
    private final Clock clock;

    @Autowired
    public NolioWebhookSignatureVerifier(@Value("${nolio.webhook-secret:}") String secret) {
        this(secret, Clock.systemUTC());
    }

    NolioWebhookSignatureVerifier(String secret, Clock clock) {
        this.secret = secret == null || secret.isBlank() ? null : secret.getBytes(StandardCharsets.UTF_8);
        this.clock = clock;
    }

    public boolean isConfigured() {
        return secret != null;
    }

    /** Checks a delivery to Koval's shared app webhook. */
    public boolean verify(byte[] rawBody, String header) {
        return verify(secret, rawBody, header);
    }

    /** Checks a delivery signed with {@code signingSecret} (a user's own app). */
    public boolean verify(String signingSecret, byte[] rawBody, String header) {
        if (signingSecret == null || signingSecret.isBlank()) return false;
        return verify(signingSecret.getBytes(StandardCharsets.UTF_8), rawBody, header);
    }

    private boolean verify(byte[] secret, byte[] rawBody, String header) {
        if (secret == null || header == null || rawBody == null) return false;
        String timestamp = null;
        String signature = null;
        for (String part : header.split(",")) {
            int eq = part.indexOf('=');
            if (eq <= 0) continue;
            String key = part.substring(0, eq).trim();
            String value = part.substring(eq + 1).trim();
            if ("t".equals(key)) timestamp = value;
            else if ("v1".equals(key) && signature == null) signature = value;
        }
        if (timestamp == null || signature == null) return false;

        long sentAt;
        try {
            sentAt = Long.parseLong(timestamp);
        } catch (NumberFormatException e) {
            return false;
        }
        if (Math.abs(clock.instant().getEpochSecond() - sentAt) > TOLERANCE_SECONDS) return false;

        byte[] expected = hmac(secret, (timestamp + ".").getBytes(StandardCharsets.UTF_8), rawBody);
        byte[] received;
        try {
            received = HexFormat.of().parseHex(signature.toLowerCase());
        } catch (IllegalArgumentException e) {
            return false;
        }
        return MessageDigest.isEqual(expected, received);
    }

    private static byte[] hmac(byte[] secret, byte[] prefix, byte[] body) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            mac.update(prefix);
            return mac.doFinal(body);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HmacSHA256 unavailable", e);
        }
    }
}
