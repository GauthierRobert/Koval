package com.koval.trainingplannerbackend.integration.suunto;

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
import java.util.Base64;
import java.util.HexFormat;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SuuntoWebhookControllerTest {

    private static final String SECRET = "suunto-notification-secret";
    private static final byte[] BODY = """
            {"username":"suunto-athlete","workoutid":"5f1e2d3c4b5a"}
            """.getBytes(StandardCharsets.UTF_8);

    private SuuntoActivitySyncService syncService;
    private InboundWebhookStore store;
    private UserRepository userRepository;
    private User user;

    @BeforeEach
    void setUp() {
        syncService = mock(SuuntoActivitySyncService.class);
        store = mock(InboundWebhookStore.class);
        userRepository = mock(UserRepository.class);
        user = new User();
        user.setId("user-1");
        when(userRepository.findBySuuntoUserId("suunto-athlete")).thenReturn(Optional.of(user));
    }

    private SuuntoWebhookController controller(String secret) {
        return new SuuntoWebhookController(store, mock(WebhookRateLimiter.class),
                new SuuntoWebhookSignatureVerifier(secret), new ObjectMapper());
    }

    @Test
    void validHexSignature_importsWorkout() {
        SuuntoWebhookSignatureVerifier verifier = new SuuntoWebhookSignatureVerifier(SECRET);

        ResponseEntity<Void> response = controller(SECRET).receive(verifier.sign(BODY), BODY, null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        verify(store).accept(argThat(e -> "suunto-athlete:5f1e2d3c4b5a".equals(e.dedupeKey())));
    }

    @Test
    void validBase64Signature_isAccepted() {
        SuuntoWebhookSignatureVerifier verifier = new SuuntoWebhookSignatureVerifier(SECRET);
        String base64 = Base64.getEncoder().encodeToString(HexFormat.of().parseHex(verifier.sign(BODY)));

        ResponseEntity<Void> response = controller(SECRET).receive(base64, BODY, null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    void invalidSignature_isRejectedWhenSecretConfigured() {
        ResponseEntity<Void> response = controller(SECRET).receive("deadbeef", BODY, null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        verify(store, never()).accept(any());
    }

    @Test
    void missingSignature_isRejectedWhenSecretConfigured() {
        ResponseEntity<Void> response = controller(SECRET).receive(null, BODY, null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void noSecretConfigured_rejectsEveryNotification() {
        ResponseEntity<Void> response = controller("").receive(null, BODY, null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        verify(store, never()).accept(any());
    }

    @Test
    void pathTraversalWorkoutId_isRejected() {
        byte[] body = """
                {"username":"suunto-athlete","workoutid":"../../v2/user"}
                """.getBytes(StandardCharsets.UTF_8);
        String signature = new SuuntoWebhookSignatureVerifier(SECRET).sign(body);

        ResponseEntity<Void> response = controller(SECRET).receive(signature, body, null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        verify(store, never()).accept(any());
    }

    @Test
    void resourceIdValidation() {
        assertThat(SuuntoApiClient.isValidResourceId("abc-123_DEF")).isTrue();
        assertThat(SuuntoApiClient.isValidResourceId("a/b")).isFalse();
        assertThat(SuuntoApiClient.isValidResourceId("a?b=c")).isFalse();
        assertThat(SuuntoApiClient.isValidResourceId("")).isFalse();
        assertThat(SuuntoApiClient.isValidResourceId(null)).isFalse();
    }

    @Test
    void handler_importsTheNotifiedWorkout() {
        InboundWebhookEvent event = new InboundWebhookEvent();
        event.setPayload("{\"username\":\"suunto-athlete\",\"workoutid\":\"5f1e2d3c4b5a\"}");

        new SuuntoWebhookHandler(syncService, userRepository, new ObjectMapper()).handle(event);

        verify(syncService).importSingleWorkout(user, "5f1e2d3c4b5a");
    }
}
