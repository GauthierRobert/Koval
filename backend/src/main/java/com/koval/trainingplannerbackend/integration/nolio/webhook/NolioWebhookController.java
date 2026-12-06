package com.koval.trainingplannerbackend.integration.nolio.webhook;

import com.koval.trainingplannerbackend.integration.nolio.app.NolioPersonalApp;
import com.koval.trainingplannerbackend.integration.nolio.app.NolioPersonalAppRepository;
import com.koval.trainingplannerbackend.integration.webhook.InboundWebhookStore;
import com.koval.trainingplannerbackend.integration.webhook.WebhookPayloads;
import com.koval.trainingplannerbackend.integration.webhook.WebhookRateLimiter;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.time.Duration;

/**
 * Receiver of Nolio API v2 webhooks. v2 has one URL per app (set in Nolio, Settings >
 * MCP and API > Webhooks): {@code https://<backend>/api/integration/nolio/webhook}.
 * Requests are authenticated by the {@code Webhook-Signature} HMAC over the raw body,
 * so the body is read as bytes and verified before it is parsed. Unauthenticated in
 * SecurityConfig. Stores the event, acks with 200 and processes it asynchronously with retries
 * ({@link NolioWebhookDispatcher}); Nolio retries non-2xx deliveries and disables the webhook
 * after 20 consecutive failures.
 *
 * <p>{@code planned.training.created} is processed {@code nolio.webhook.planned-created-delay}
 * later: when it is the echo of our own push, Nolio may deliver it before the push has saved the
 * new id, and handling it at once would import our own workout back as a duplicate.
 *
 * A user's own app has its own URL, {@code /api/integration/nolio/webhook/{appId}}, signed
 * with that app's secret; its events may only change that user's data.
 */
@RestController
public class NolioWebhookController {

    private static final Logger log = LoggerFactory.getLogger(NolioWebhookController.class);

    private final NolioWebhookSignatureVerifier verifier;
    private final InboundWebhookStore webhookStore;
    private final WebhookRateLimiter rateLimiter;
    private final NolioPersonalAppRepository personalAppRepository;
    private final Duration plannedCreatedDelay;

    public NolioWebhookController(NolioWebhookSignatureVerifier verifier,
                                  InboundWebhookStore webhookStore,
                                  WebhookRateLimiter rateLimiter,
                                  NolioPersonalAppRepository personalAppRepository,
                                  @Value("${nolio.webhook.planned-created-delay:PT20S}") Duration plannedCreatedDelay) {
        this.verifier = verifier;
        this.webhookStore = webhookStore;
        this.rateLimiter = rateLimiter;
        this.personalAppRepository = personalAppRepository;
        this.plannedCreatedDelay = plannedCreatedDelay;
    }

    @PostMapping("/api/integration/nolio/webhook")
    public ResponseEntity<Void> receive(@RequestHeader(value = "Webhook-Signature", required = false) String signature,
                                        @RequestBody(required = false) byte[] body,
                                        HttpServletRequest request) {
        rateLimiter.check(NolioWebhookDispatcher.PROVIDER, request);
        if (!verifier.isConfigured()) {
            log.warn("Nolio webhook received but NOLIO_WEBHOOK_SECRET is not configured: rejecting");
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        if (!verifier.verify(body, signature)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        return accept(NolioWebhookEvent.parse(body), body);
    }

    @PostMapping("/api/integration/nolio/webhook/{appId}")
    public ResponseEntity<Void> receivePersonal(@PathVariable String appId,
                                                @RequestHeader(value = "Webhook-Signature", required = false) String signature,
                                                @RequestBody(required = false) byte[] body,
                                                HttpServletRequest request) {
        rateLimiter.check(NolioWebhookDispatcher.PROVIDER, request);
        NolioPersonalApp app = personalAppRepository.findById(appId).orElse(null);
        // Same answer for an unknown app and a bad signature: the URL must not reveal which ids exist.
        if (app == null || !verifier.verify(app.getWebhookSecret(), body, signature)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        NolioWebhookEvent event = NolioWebhookEvent.parse(body);
        return accept(event == null ? null : event.ownedBy(app.getUserId()), body);
    }

    private ResponseEntity<Void> accept(NolioWebhookEvent event, byte[] body) {
        if (event == null) {
            return ResponseEntity.badRequest().build();
        }
        String payload = new String(body, StandardCharsets.UTF_8);
        String dedupeKey = event.dedupKey() != null ? event.dedupKey() : WebhookPayloads.sha256(payload);
        Duration delay = NolioWebhookDispatcher.PLANNED_CREATED.equals(event.type()) ? plannedCreatedDelay : Duration.ZERO;
        webhookStore.accept(new InboundWebhookStore.Event(NolioWebhookDispatcher.PROVIDER, event.type(),
                dedupeKey, payload, event.ownerUserId()), delay);
        return ResponseEntity.ok().build();
    }
}
