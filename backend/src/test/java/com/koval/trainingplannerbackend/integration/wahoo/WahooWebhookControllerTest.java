package com.koval.trainingplannerbackend.integration.wahoo;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.integration.webhook.InboundWebhookEvent;
import com.koval.trainingplannerbackend.integration.webhook.InboundWebhookStore;
import com.koval.trainingplannerbackend.integration.webhook.WebhookRateLimiter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;

import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class WahooWebhookControllerTest {

    private static final byte[] BODY = """
            {"event_type":"workout_summary","webhook_token":"hook-token","user":{"id":60462},
             "workout_summary":{"id":8297,"distance_accum":"1000.00","file":{"url":"https://cdn.wahooligan.com/a.fit"},
                                "workout":{"id":147564959,"workout_type_id":0,"starts":"2026-12-01T07:30:00.000Z"}}}
            """.getBytes(StandardCharsets.UTF_8);

    private final ObjectMapper objectMapper = new ObjectMapper();
    private WahooOAuthService oauthService;
    private InboundWebhookStore store;
    private WahooWebhookController controller;
    private final MockHttpServletRequest request = new MockHttpServletRequest();

    @BeforeEach
    void setUp() {
        oauthService = mock(WahooOAuthService.class);
        store = mock(InboundWebhookStore.class);
        when(oauthService.isValidWebhookToken("hook-token")).thenReturn(true);
        controller = new WahooWebhookController(oauthService, store, mock(WebhookRateLimiter.class), objectMapper);
    }

    @Test
    void receive_wrongToken_isUnauthorizedAndStoresNothing() {
        byte[] body = new String(BODY, StandardCharsets.UTF_8).replace("hook-token", "nope").getBytes(StandardCharsets.UTF_8);

        assertThat(controller.receive(body, request).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        verify(store, never()).accept(any());
    }

    @Test
    void receive_workoutSummary_storesItWithoutTheToken() {
        assertThat(controller.receive(BODY, request).getStatusCode()).isEqualTo(HttpStatus.OK);

        ArgumentCaptor<InboundWebhookStore.Event> event = ArgumentCaptor.forClass(InboundWebhookStore.Event.class);
        verify(store).accept(event.capture());
        assertThat(event.getValue().provider()).isEqualTo(WahooWebhookHandler.PROVIDER);
        assertThat(event.getValue().payload()).contains("\"userId\":\"60462\"", "147564959").doesNotContain("hook-token");
    }

    @Test
    void receive_otherEventType_isAcknowledgedAndIgnored() {
        byte[] body = """
                {"event_type":"something_else","webhook_token":"hook-token"}
                """.getBytes(StandardCharsets.UTF_8);

        assertThat(controller.receive(body, request).getStatusCode()).isEqualTo(HttpStatus.OK);
        verify(store, never()).accept(any());
    }

    @Test
    @SuppressWarnings("unchecked")
    void handler_importsSummaryForTheLinkedUser() {
        WahooActivitySyncService syncService = mock(WahooActivitySyncService.class);
        UserRepository userRepository = mock(UserRepository.class);
        User user = new User();
        user.setId("u1");
        when(userRepository.findByWahooUserId("60462")).thenReturn(Optional.of(user));
        WahooWebhookHandler handler = new WahooWebhookHandler(syncService, userRepository, objectMapper);
        InboundWebhookEvent event = new InboundWebhookEvent();
        event.setPayload("{\"userId\":\"60462\",\"workout_summary\":{\"id\":1,\"workout\":{\"id\":9}}}");

        handler.handle(event);

        verify(syncService).importPushedSummary(eq(user), argThat((Map<String, Object> s) -> s.get("workout") != null));
    }
}
