package com.koval.trainingplannerbackend.integration.garmin;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.integration.webhook.InboundWebhookEvent;
import com.koval.trainingplannerbackend.integration.webhook.InboundWebhookStore;
import com.koval.trainingplannerbackend.integration.webhook.WebhookRateLimiter;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;

import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

class GarminWebhookControllerTest {

    private static final byte[] BODY = """
            {"activities":[{"userId":"g-1","activityId":1}],
             "activityFiles":[{"userId":"g-1","activityId":1,"callbackURL":"https://apis.garmin.com/f?id=1"}]}
            """.getBytes(StandardCharsets.UTF_8);

    private final InboundWebhookStore store = mock(InboundWebhookStore.class);
    private final MockHttpServletRequest request = new MockHttpServletRequest();

    private GarminWebhookController controller(String token) {
        return new GarminWebhookController(store, mock(WebhookRateLimiter.class), new ObjectMapper(), token);
    }

    @Test
    void validToken_storesOneEventPerFeedEntry() {
        assertThat(controller("tok").receive("tok", BODY, request).getStatusCode()).isEqualTo(HttpStatus.OK);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<InboundWebhookStore.Event>> events = ArgumentCaptor.forClass(List.class);
        verify(store).acceptAll(events.capture());
        assertThat(events.getValue()).extracting(InboundWebhookStore.Event::eventType)
                .containsExactly("activities", "activityFiles");
        assertThat(events.getValue()).allMatch(e -> GarminWebhookHandler.PROVIDER.equals(e.provider()));
    }

    @Test
    void wrongOrMissingToken_isRejected() {
        assertThat(controller("tok").receive("nope", BODY, request).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(controller("tok").receive(null, BODY, request).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        verify(store, never()).accept(any());
        verify(store, never()).acceptAll(any());
    }

    @Test
    void noTokenConfigured_rejectsEveryNotification() {
        assertThat(controller("").receive(null, BODY, request).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(controller("").receive("", BODY, request).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        verify(store, never()).acceptAll(any());
    }

    @Test
    void malformedBody_isBadRequest() {
        byte[] notJson = "not json".getBytes(StandardCharsets.UTF_8);
        assertThat(controller("tok").receive("tok", notJson, request).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(controller("tok").receive("tok", null, request).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void handler_routesTheStoredEntryToItsFeed() {
        GarminNotificationService notifications = mock(GarminNotificationService.class);
        InboundWebhookEvent event = new InboundWebhookEvent();
        event.setEventType("activityFiles");
        event.setPayload("{\"userId\":\"g-1\",\"activityId\":1}");

        new GarminWebhookHandler(notifications, new ObjectMapper()).handle(event);

        verify(notifications).handleEntry(eq("activityFiles"), argThat(n -> "g-1".equals(n.path("userId").asText())));
    }
}
