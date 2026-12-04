package com.koval.trainingplannerbackend.integration.nolio.webhook;

import org.junit.jupiter.api.Test;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HexFormat;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class NolioWebhookSignatureVerifierTest {

    private static final String SECRET = "whsec_test";
    private static final long NOW = 1_759_744_800L;
    private static final byte[] BODY = "{\"id\":\"evt_1\",\"type\":\"ping\",\"data\":{\"object\":{}}}"
            .getBytes(StandardCharsets.UTF_8);

    private final NolioWebhookSignatureVerifier verifier = new NolioWebhookSignatureVerifier(
            SECRET, Clock.fixed(Instant.ofEpochSecond(NOW), ZoneOffset.UTC));

    private static String sign(long timestamp, byte[] body, String secret) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        mac.update((timestamp + ".").getBytes(StandardCharsets.UTF_8));
        return "t=" + timestamp + ",v1=" + HexFormat.of().formatHex(mac.doFinal(body));
    }

    @Test
    void validSignature_isAccepted() throws Exception {
        assertTrue(verifier.verify(BODY, sign(NOW, BODY, SECRET)));
        assertTrue(verifier.verify(BODY, sign(NOW - 200, BODY, SECRET)));
    }

    @Test
    void wrongSecret_tamperedBody_orStaleTimestamp_areRejected() throws Exception {
        assertFalse(verifier.verify(BODY, sign(NOW, BODY, "whsec_other")));
        assertFalse(verifier.verify("{}".getBytes(StandardCharsets.UTF_8), sign(NOW, BODY, SECRET)));
        assertFalse(verifier.verify(BODY, sign(NOW - NolioWebhookSignatureVerifier.TOLERANCE_SECONDS - 1, BODY, SECRET)));
    }

    @Test
    void malformedOrMissingHeader_isRejected() {
        assertFalse(verifier.verify(BODY, null));
        assertFalse(verifier.verify(BODY, "v1=abc"));
        assertFalse(verifier.verify(BODY, "t=notanumber,v1=abc"));
        assertFalse(verifier.verify(BODY, "t=" + NOW + ",v1=zz"));
    }

    @Test
    void personalAppSecret_verifiesWithThatSecretOnly() throws Exception {
        String personal = "whsec_personal";
        assertTrue(verifier.verify(personal, BODY, sign(NOW, BODY, personal)));
        assertFalse(verifier.verify(personal, BODY, sign(NOW, BODY, SECRET)));
        assertFalse(verifier.verify((String) null, BODY, sign(NOW, BODY, personal)));
        assertFalse(verifier.verify("", BODY, sign(NOW, BODY, personal)));
    }

    @Test
    void unconfiguredSecret_rejectsEverything() throws Exception {
        NolioWebhookSignatureVerifier unconfigured = new NolioWebhookSignatureVerifier("");
        assertFalse(unconfigured.isConfigured());
        assertFalse(unconfigured.verify(BODY, sign(Instant.now().getEpochSecond(), BODY, SECRET)));
    }
}
