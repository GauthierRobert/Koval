package com.koval.trainingplannerbackend.integration.polar;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.nio.charset.StandardCharsets;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class PolarWebhookControllerTest {

    private static final String SECRET = "polar-signature-secret";
    private static final byte[] EXERCISE = """
            {"event":"EXERCISE","user_id":12345,"entity_id":"abc","url":"https://www.polaraccesslink.com/v3/exercises/abc"}
            """.getBytes(StandardCharsets.UTF_8);

    private PolarActivitySyncService syncService;
    private UserRepository userRepository;
    private PolarWebhookSignatureVerifier verifier;
    private PolarWebhookController controller;

    @BeforeEach
    void setUp() {
        syncService = mock(PolarActivitySyncService.class);
        userRepository = mock(UserRepository.class);
        verifier = new PolarWebhookSignatureVerifier(SECRET);
        controller = new PolarWebhookController(verifier, syncService, userRepository, new ObjectMapper());
        User user = new User();
        user.setId("user-1");
        when(userRepository.findByPolarUserId("12345")).thenReturn(Optional.of(user));
    }

    @Test
    void receive_validSignature_importsExercises() {
        ResponseEntity<Void> response = controller.receive("EXERCISE", verifier.sign(EXERCISE), EXERCISE);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        verify(syncService, timeout(2000)).importNewExercises("user-1");
    }

    @Test
    void receive_uppercaseHexSignature_isAccepted() {
        ResponseEntity<Void> response = controller.receive("EXERCISE", verifier.sign(EXERCISE).toUpperCase(), EXERCISE);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    void receive_invalidSignature_returns401WithoutImport() {
        ResponseEntity<Void> response = controller.receive("EXERCISE", "deadbeef", EXERCISE);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        verify(syncService, never()).importNewExercises(anyString());
    }

    @Test
    void receive_missingSignature_returns401() {
        ResponseEntity<Void> response = controller.receive("EXERCISE", null, EXERCISE);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        verify(syncService, never()).importNewExercises(anyString());
    }

    @Test
    void receive_signatureOfDifferentBody_returns401() {
        byte[] tampered = new String(EXERCISE, StandardCharsets.UTF_8).replace("12345", "99999")
                .getBytes(StandardCharsets.UTF_8);

        ResponseEntity<Void> response = controller.receive("EXERCISE", verifier.sign(EXERCISE), tampered);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void receive_secretNotConfigured_rejectsEvents() {
        PolarWebhookController unconfigured = new PolarWebhookController(
                new PolarWebhookSignatureVerifier(""), syncService, userRepository, new ObjectMapper());

        ResponseEntity<Void> response = unconfigured.receive("EXERCISE", "anything", EXERCISE);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        verify(syncService, never()).importNewExercises(anyString());
    }

    @Test
    void receive_ping_isAcknowledgedWithoutSignatureOrProcessing() {
        byte[] ping = "{\"timestamp\":\"2026-12-02T10:00:00Z\",\"event\":\"PING\"}".getBytes(StandardCharsets.UTF_8);
        PolarWebhookController unconfigured = new PolarWebhookController(
                new PolarWebhookSignatureVerifier(""), syncService, userRepository, new ObjectMapper());

        ResponseEntity<Void> response = unconfigured.receive("PING", null, ping);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        verify(syncService, never()).importNewExercises(anyString());
    }

    @Test
    void receive_malformedBody_returns400() {
        ResponseEntity<Void> response = controller.receive("EXERCISE", "x", "not-json".getBytes(StandardCharsets.UTF_8));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }
}
