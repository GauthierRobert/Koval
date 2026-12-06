package com.koval.trainingplannerbackend.integration.coros;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.exceptions.RateLimitException;
import com.koval.trainingplannerbackend.integration.webhook.InboundWebhookEvent;
import com.koval.trainingplannerbackend.integration.webhook.InboundWebhookStore;
import com.koval.trainingplannerbackend.integration.webhook.WebhookRateLimiter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;

import java.nio.charset.StandardCharsets;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class CorosWebhookControllerTest {

    private static final byte[] BODY = """
            {"sportDataList":[{"openId":"open-1","labelId":"L9","mode":8},
                              {"openId":"open-1","labelId":"L10","mode":9},
                              {"labelId":"no-open-id"}]}
            """.getBytes(StandardCharsets.UTF_8);

    private final ObjectMapper objectMapper = new ObjectMapper();
    private CorosOAuthService oauthService;
    private InboundWebhookStore store;
    private WebhookRateLimiter rateLimiter;
    private CorosWebhookController controller;
    private final MockHttpServletRequest request = new MockHttpServletRequest();

    @BeforeEach
    void setUp() {
        oauthService = mock(CorosOAuthService.class);
        store = mock(InboundWebhookStore.class);
        rateLimiter = mock(WebhookRateLimiter.class);
        when(oauthService.isValidWebhookCredentials("cid", "csecret")).thenReturn(true);
        controller = new CorosWebhookController(oauthService, store, rateLimiter, objectMapper);
    }

    @Test
    void receive_badCredentials_isUnauthorizedAndStoresNothing() {
        assertThat(controller.receive("cid", "wrong", BODY, request).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        verify(store, never()).accept(any());
    }

    @Test
    void receive_validPush_storesOneEventPerRecordAndAcks() {
        var response = controller.receive("cid", "csecret", BODY, request);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).containsEntry("result", "0000");
        ArgumentCaptor<InboundWebhookStore.Event> events = ArgumentCaptor.forClass(InboundWebhookStore.Event.class);
        verify(store, times(2)).accept(events.capture());
        assertThat(events.getAllValues()).allMatch(e -> CorosWebhookHandler.PROVIDER.equals(e.provider()));
        assertThat(events.getAllValues().get(0).payload()).contains("\"labelId\":\"L9\"");
        assertThat(events.getAllValues().get(0).dedupeKey()).isNotEqualTo(events.getAllValues().get(1).dedupeKey());
    }

    @Test
    void receive_rateLimited_throwsBeforeStoring() {
        doThrow(new RateLimitException("slow down")).when(rateLimiter).check(eq(CorosWebhookHandler.PROVIDER), any());

        assertThatThrownBy(() -> controller.receive("cid", "csecret", BODY, request))
                .isInstanceOf(RateLimitException.class);
        verify(store, never()).accept(any());
    }

    @Test
    void handler_importsTheRecordForTheLinkedUser() {
        CorosActivitySyncService syncService = mock(CorosActivitySyncService.class);
        UserRepository userRepository = mock(UserRepository.class);
        User user = new User();
        user.setId("u1");
        when(userRepository.findByCorosOpenId("open-1")).thenReturn(Optional.of(user));
        CorosWebhookHandler handler = new CorosWebhookHandler(syncService, userRepository, objectMapper);
        InboundWebhookEvent event = new InboundWebhookEvent();
        event.setPayload("{\"openId\":\"open-1\",\"labelId\":\"L9\",\"mode\":8}");

        handler.handle(event);

        verify(syncService).importPushedActivity(eq(user), argThat(m -> "L9".equals(m.get("labelId"))));
    }

    @Test
    void handler_unknownOpenId_isIgnored() {
        CorosActivitySyncService syncService = mock(CorosActivitySyncService.class);
        UserRepository userRepository = mock(UserRepository.class);
        when(userRepository.findByCorosOpenId("other")).thenReturn(Optional.empty());
        InboundWebhookEvent event = new InboundWebhookEvent();
        event.setPayload("{\"openId\":\"other\",\"labelId\":\"L9\"}");

        new CorosWebhookHandler(syncService, userRepository, objectMapper).handle(event);

        verify(syncService, never()).importPushedActivity(any(), any());
    }
}
