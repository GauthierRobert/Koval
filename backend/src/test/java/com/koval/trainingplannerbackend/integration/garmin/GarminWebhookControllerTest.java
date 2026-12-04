package com.koval.trainingplannerbackend.integration.garmin;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.after;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;

class GarminWebhookControllerTest {

    private static final byte[] BODY = "{\"activities\":[{\"userId\":\"g-1\",\"activityId\":1}]}"
            .getBytes(StandardCharsets.UTF_8);

    private final GarminNotificationService notifications = mock(GarminNotificationService.class);

    private GarminWebhookController controller(String token) {
        return new GarminWebhookController(notifications, new ObjectMapper(), token);
    }

    @Test
    void validToken_acksAndProcesses() {
        assertThat(controller("tok").receive("tok", BODY).getStatusCode()).isEqualTo(HttpStatus.OK);
        verify(notifications, timeout(2000)).handle(any());
    }

    @Test
    void wrongOrMissingToken_isRejected() {
        assertThat(controller("tok").receive("nope", BODY).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(controller("tok").receive(null, BODY).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        verify(notifications, after(300).never()).handle(any());
    }

    @Test
    void noTokenConfigured_acceptsNotifications() {
        assertThat(controller("").receive(null, BODY).getStatusCode()).isEqualTo(HttpStatus.OK);
        verify(notifications, timeout(2000)).handle(any());
    }

    @Test
    void malformedBody_isBadRequest() {
        byte[] notJson = "not json".getBytes(StandardCharsets.UTF_8);
        assertThat(controller("").receive(null, notJson).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(controller("").receive(null, null).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }
}
