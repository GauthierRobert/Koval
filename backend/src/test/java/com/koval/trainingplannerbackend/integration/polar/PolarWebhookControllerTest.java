package com.koval.trainingplannerbackend.integration.polar;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.integration.webhook.InboundWebhookEvent;
import com.koval.trainingplannerbackend.integration.webhook.InboundWebhookStore;
import com.koval.trainingplannerbackend.integration.webhook.WebhookRateLimiter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.nio.charset.StandardCharsets;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class PolarWebhookControllerTest {

    private static final String SECRET = "polar-signature-secret";
    private static final byte[] EXERCISE = """
            {"event":"EXERCISE","user_id":12345,"entity_id":"abc","url":"https://www.polaraccesslink.com/v3/exercises/abc"}
            """.getBytes(StandardCharsets.UTF_8);

    private PolarActivitySyncService syncService;
    private InboundWebhookStore store;
    private UserRepository userRepository;
    private PolarWebhookSignatureVerifier verifier;
    private PolarWebhookController controller;

    @BeforeEach
    void setUp() {
        syncService = mock(PolarActivitySyncService.class);
        store = mock(InboundWebhookStore.class);
        userRepository = mock(UserRepository.class);
        verifier = new PolarWebhookSignatureVerifier(SECRET);
        controller = new PolarWebhookController(verifier, store, mock(WebhookRateLimiter.class), new ObjectMapper());
        User user = new User();
        user.setId("user-1");
        when(userRepository.findByPolarUserId("12345")).thenReturn(Optional.of(user));
    }

    @Test
    void receive_validSignature_importsExercises() {
        ResponseEntity<Void> response = controller.receive("EXERCISE", verifier.sign(EXERCISE), EXERCISE, null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        verify(store).accept(argThat(e -> "EXERCISE:12345:abc".equals(e.dedupeKey())
                && PolarWebhookHandler.PROVIDER.equals(e.provider())));
    }

    @Test
    void receive_uppercaseHexSignature_isAccepted() {
        ResponseEntity<Void> response = controller.receive("EXERCISE", verifier.sign(EXERCISE).toUpperCase(), EXERCISE, null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    void receive_invalidSignature_returns401WithoutImport() {
        ResponseEntity<Void> response = controller.receive("EXERCISE", "deadbeef", EXERCISE, null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        verify(store, never()).accept(any());
    }

    @Test
    void receive_missingSignature_returns401() {
        ResponseEntity<Void> response = controller.receive("EXERCISE", null, EXERCISE, null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        verify(store, never()).accept(any());
    }

    @Test
    void receive_signatureOfDifferentBody_returns401() {
        byte[] tampered = new String(EXERCISE, StandardCharsets.UTF_8).replace("12345", "99999")
                .getBytes(StandardCharsets.UTF_8);

        ResponseEntity<Void> response = controller.receive("EXERCISE", verifier.sign(EXERCISE), tampered, null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void receive_secretNotConfigured_rejectsEvents() {
        PolarWebhookController unconfigured = new PolarWebhookController(
                new PolarWebhookSignatureVerifier(""), store, mock(WebhookRateLimiter.class), new ObjectMapper());

        ResponseEntity<Void> response = unconfigured.receive("EXERCISE", "anything", EXERCISE, null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        verify(store, never()).accept(any());
    }

    @Test
    void receive_ping_isAcknowledgedWithoutSignatureOrProcessing() {
        byte[] ping = "{\"timestamp\":\"2026-12-02T10:00:00Z\",\"event\":\"PING\"}".getBytes(StandardCharsets.UTF_8);
        PolarWebhookController unconfigured = new PolarWebhookController(
                new PolarWebhookSignatureVerifier(""), store, mock(WebhookRateLimiter.class), new ObjectMapper());

        ResponseEntity<Void> response = unconfigured.receive("PING", null, ping, null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        verify(store, never()).accept(any());
    }

    @Test
    void receive_malformedBody_returns400() {
        ResponseEntity<Void> response = controller.receive("EXERCISE", "x", "not-json".getBytes(StandardCharsets.UTF_8), null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void handler_importsNewExercisesForTheLinkedUser() {
        InboundWebhookEvent event = new InboundWebhookEvent();
        event.setPayload(new String(EXERCISE, StandardCharsets.UTF_8));

        new PolarWebhookHandler(syncService, userRepository, new ObjectMapper()).handle(event);

        verify(syncService).importNewExercises(argThat((User u) -> "user-1".equals(u.getId())));
    }
}
