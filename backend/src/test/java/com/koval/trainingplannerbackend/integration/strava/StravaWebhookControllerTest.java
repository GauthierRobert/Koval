package com.koval.trainingplannerbackend.integration.strava;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.exceptions.RateLimitException;
import com.koval.trainingplannerbackend.integration.webhook.InboundWebhookEvent;
import com.koval.trainingplannerbackend.integration.webhook.InboundWebhookStore;
import com.koval.trainingplannerbackend.integration.webhook.WebhookRateLimiter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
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
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class StravaWebhookControllerTest {

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final MockHttpServletRequest request = new MockHttpServletRequest();
    private InboundWebhookStore store;
    private WebhookRateLimiter rateLimiter;
    private StravaWebhookController controller;

    @BeforeEach
    void setUp() {
        store = mock(InboundWebhookStore.class);
        rateLimiter = mock(WebhookRateLimiter.class);
        controller = new StravaWebhookController(store, rateLimiter, objectMapper,
                mock(StravaWebhookSubscriptionService.class), "verify", "admin");
    }

    private static byte[] body(String json) {
        return json.getBytes(StandardCharsets.UTF_8);
    }

    @Test
    void activityCreate_isStoredWithAStableDedupeKey() {
        var response = controller.receiveEvent(body("""
                {"object_type":"activity","aspect_type":"create","object_id":999,"owner_id":111,"event_time":1765000000}
                """), request);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        verify(store).accept(argThat(e -> StravaWebhookHandler.PROVIDER.equals(e.provider())
                && "activity:create".equals(e.eventType())
                && "activity:create:999:1765000000".equals(e.dedupeKey())));
    }

    @Test
    void activityUpdateAndDelete_areStored() {
        controller.receiveEvent(body("""
                {"object_type":"activity","aspect_type":"update","object_id":999,"owner_id":111,"event_time":1,
                 "updates":{"title":"New"}}
                """), request);
        controller.receiveEvent(body("""
                {"object_type":"activity","aspect_type":"delete","object_id":999,"owner_id":111,"event_time":2}
                """), request);

        verify(store).accept(argThat(e -> "activity:update".equals(e.eventType())));
        verify(store).accept(argThat(e -> "activity:delete".equals(e.eventType())));
    }

    @Test
    void athleteDeauthorization_isStored_otherAthleteUpdatesAreNot() {
        controller.receiveEvent(body("""
                {"object_type":"athlete","aspect_type":"update","object_id":111,"owner_id":111,"event_time":3,
                 "updates":{"authorized":"false"}}
                """), request);
        controller.receiveEvent(body("""
                {"object_type":"athlete","aspect_type":"update","object_id":111,"owner_id":111,"event_time":4,
                 "updates":{"name":"x"}}
                """), request);

        verify(store).accept(argThat(e -> "athlete:update".equals(e.eventType())));
        verify(store, org.mockito.Mockito.times(1)).accept(any());
    }

    @Test
    void malformedBody_isBadRequest() {
        assertThat(controller.receiveEvent(body("nope"), request).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        verify(store, never()).accept(any());
    }

    @Test
    void rateLimited_throws429BeforeStoring() {
        doThrow(new RateLimitException("slow down")).when(rateLimiter).check(eq(StravaWebhookHandler.PROVIDER), any());

        assertThatThrownBy(() -> controller.receiveEvent(body("{}"), request)).isInstanceOf(RateLimitException.class);
        verify(store, never()).accept(any());
    }

    @Test
    void subscriptionValidation_echoesTheChallenge() {
        assertThat(controller.validateSubscription("subscribe", "verify", "abc").getBody())
                .containsEntry("hub.challenge", "abc");
        assertThat(controller.validateSubscription("subscribe", "wrong", "abc").getStatusCode().value()).isEqualTo(403);
    }

    // ── handler routing ──────────────────────────────────────────────────

    private record HandlerFixture(StravaWebhookHandler handler, StravaActivitySyncService sync,
                                  StravaActivityLifecycleService lifecycle, User user) {}

    private HandlerFixture handlerFixture() {
        StravaActivitySyncService sync = mock(StravaActivitySyncService.class);
        StravaActivityLifecycleService lifecycle = mock(StravaActivityLifecycleService.class);
        UserRepository users = mock(UserRepository.class);
        User user = new User();
        user.setId("u1");
        when(users.findByStravaId("111")).thenReturn(Optional.of(user));
        return new HandlerFixture(new StravaWebhookHandler(sync, lifecycle, users, objectMapper), sync, lifecycle, user);
    }

    private static InboundWebhookEvent stored(String json) {
        InboundWebhookEvent event = new InboundWebhookEvent();
        event.setPayload(json);
        return event;
    }

    @Test
    void handler_routesEachEventType() {
        HandlerFixture f = handlerFixture();

        f.handler().handle(stored("{\"object_type\":\"activity\",\"aspect_type\":\"create\",\"object_id\":9,\"owner_id\":111}"));
        f.handler().handle(stored("{\"object_type\":\"activity\",\"aspect_type\":\"update\",\"object_id\":9,\"owner_id\":111}"));
        f.handler().handle(stored("{\"object_type\":\"activity\",\"aspect_type\":\"delete\",\"object_id\":9,\"owner_id\":111}"));
        f.handler().handle(stored("{\"object_type\":\"athlete\",\"aspect_type\":\"update\",\"object_id\":111,\"owner_id\":111,"
                + "\"updates\":{\"authorized\":\"false\"}}"));

        verify(f.sync()).importSingleActivity(f.user(), "9");
        verify(f.lifecycle()).applyUpdate(f.user(), "9");
        verify(f.lifecycle()).applyDelete(f.user(), "9");
        verify(f.lifecycle()).deauthorize("111");
    }

    @Test
    void handler_unknownAthlete_doesNothing() {
        HandlerFixture f = handlerFixture();

        f.handler().handle(stored("{\"object_type\":\"activity\",\"aspect_type\":\"create\",\"object_id\":9,\"owner_id\":555}"));

        verifyNoInteractions(f.sync(), f.lifecycle());
    }
}
