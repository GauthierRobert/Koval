package com.koval.trainingplannerbackend.auth;

import org.junit.jupiter.api.Test;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class OAuthStateSignerTest {

    private final OAuthStateSigner signer =
            new OAuthStateSigner("test-secret-key-must-be-at-least-32-characters-long");

    @Test
    void verify_givenFreshlySignedState_returnsUserId() {
        String state = signer.sign("user-123");
        assertEquals(Optional.of("user-123"), signer.verify(state));
    }

    @Test
    void verify_givenBareUserId_returnsEmpty() {
        assertTrue(signer.verify("user-123").isEmpty());
    }

    @Test
    void verify_givenTamperedUserId_returnsEmpty() {
        String state = signer.sign("user-123");
        String forged = "victim" + state.substring("user-123".length());
        assertTrue(signer.verify(forged).isEmpty());
    }

    @Test
    void verify_givenStateSignedWithOtherSecret_returnsEmpty() {
        OAuthStateSigner other = new OAuthStateSigner("another-secret-key-that-is-also-32-characters");
        assertTrue(signer.verify(other.sign("user-123")).isEmpty());
    }

    @Test
    void verify_givenExpiredState_returnsEmpty() {
        String valid = signer.sign("user-123");
        // Rebuild with an expiry in the past; the signature no longer matches either way.
        String[] parts = valid.split("\\.");
        String expired = parts[0] + ".1." + parts[2];
        assertTrue(signer.verify(expired).isEmpty());
    }

    @Test
    void verify_givenNullOrMalformed_returnsEmpty() {
        assertTrue(signer.verify(null).isEmpty());
        assertTrue(signer.verify("").isEmpty());
        assertTrue(signer.verify("a.b").isEmpty());
    }
}
