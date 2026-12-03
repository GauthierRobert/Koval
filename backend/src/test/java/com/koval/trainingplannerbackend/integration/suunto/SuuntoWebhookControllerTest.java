package com.koval.trainingplannerbackend.integration.suunto;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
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
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.after;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SuuntoWebhookControllerTest {

    private static final String SECRET = "suunto-notification-secret";
    private static final byte[] BODY = """
            {"username":"suunto-athlete","workoutid":"5f1e2d3c4b5a"}
            """.getBytes(StandardCharsets.UTF_8);

    private SuuntoActivitySyncService syncService;
    private UserRepository userRepository;
    private User user;

    @BeforeEach
    void setUp() {
        syncService = mock(SuuntoActivitySyncService.class);
        userRepository = mock(UserRepository.class);
        user = new User();
        user.setId("user-1");
        when(userRepository.findBySuuntoUserId("suunto-athlete")).thenReturn(Optional.of(user));
    }

    private SuuntoWebhookController controller(String secret) {
        return new SuuntoWebhookController(syncService, userRepository,
                new SuuntoWebhookSignatureVerifier(secret), new ObjectMapper());
    }

    @Test
    void validHexSignature_importsWorkout() {
        SuuntoWebhookSignatureVerifier verifier = new SuuntoWebhookSignatureVerifier(SECRET);

        ResponseEntity<Void> response = controller(SECRET).receive(null, null, verifier.sign(BODY), BODY);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        verify(syncService, timeout(2000)).importSingleWorkout(user, "5f1e2d3c4b5a");
    }

    @Test
    void validBase64Signature_isAccepted() {
        SuuntoWebhookSignatureVerifier verifier = new SuuntoWebhookSignatureVerifier(SECRET);
        String base64 = Base64.getEncoder().encodeToString(HexFormat.of().parseHex(verifier.sign(BODY)));

        ResponseEntity<Void> response = controller(SECRET).receive(null, null, base64, BODY);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    void invalidSignature_isRejectedWhenSecretConfigured() {
        ResponseEntity<Void> response = controller(SECRET).receive(null, null, "deadbeef", BODY);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        verify(syncService, after(300).never()).importSingleWorkout(any(), anyString());
    }

    @Test
    void missingSignature_isRejectedWhenSecretConfigured() {
        ResponseEntity<Void> response = controller(SECRET).receive("suunto-athlete", "5f1e2d3c4b5a", null, null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void noSecretConfigured_stillProcessesUnsignedNotifications() {
        ResponseEntity<Void> response = controller("").receive("suunto-athlete", "5f1e2d3c4b5a", null, null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        verify(syncService, timeout(2000)).importSingleWorkout(user, "5f1e2d3c4b5a");
    }

    @Test
    void pathTraversalWorkoutId_isRejected() {
        ResponseEntity<Void> response = controller("").receive("suunto-athlete", "../../v2/user", null, null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        verify(syncService, after(300).never()).importSingleWorkout(any(), anyString());
    }

    @Test
    void resourceIdValidation() {
        assertThat(SuuntoApiClient.isValidResourceId("abc-123_DEF")).isTrue();
        assertThat(SuuntoApiClient.isValidResourceId("a/b")).isFalse();
        assertThat(SuuntoApiClient.isValidResourceId("a?b=c")).isFalse();
        assertThat(SuuntoApiClient.isValidResourceId("")).isFalse();
        assertThat(SuuntoApiClient.isValidResourceId(null)).isFalse();
    }
}
