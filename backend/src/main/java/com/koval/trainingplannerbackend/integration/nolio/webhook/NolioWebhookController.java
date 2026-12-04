package com.koval.trainingplannerbackend.integration.nolio.webhook;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import com.koval.trainingplannerbackend.integration.nolio.app.NolioPersonalApp;
import com.koval.trainingplannerbackend.integration.nolio.app.NolioPersonalAppRepository;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

/**
 * Receiver of Nolio API v2 webhooks. v2 has one URL per app (set in Nolio, Settings >
 * MCP and API > Webhooks): {@code https://<backend>/api/integration/nolio/webhook}.
 * Requests are authenticated by the {@code Webhook-Signature} HMAC over the raw body,
 * so the body is read as bytes and verified before it is parsed. Unauthenticated in
 * SecurityConfig. Acks with 200 immediately and processes asynchronously; Nolio
 * retries non-2xx deliveries and disables the webhook after 20 consecutive failures.
 *
 * A user's own app has its own URL, {@code /api/integration/nolio/webhook/{appId}}, signed
 * with that app's secret; its events may only change that user's data.
 */
@RestController
public class NolioWebhookController {

    private static final Logger log = LoggerFactory.getLogger(NolioWebhookController.class);

    private final NolioWebhookSignatureVerifier verifier;
    private final NolioWebhookDispatcher dispatcher;
    private final NolioPersonalAppRepository personalAppRepository;

    public NolioWebhookController(NolioWebhookSignatureVerifier verifier,
                                  NolioWebhookDispatcher dispatcher,
                                  NolioPersonalAppRepository personalAppRepository) {
        this.verifier = verifier;
        this.dispatcher = dispatcher;
        this.personalAppRepository = personalAppRepository;
    }

    @PostMapping("/api/integration/nolio/webhook")
    public ResponseEntity<Void> receive(@RequestHeader(value = "Webhook-Signature", required = false) String signature,
                                        @RequestBody(required = false) byte[] body) {
        if (!verifier.isConfigured()) {
            log.warn("Nolio webhook received but NOLIO_WEBHOOK_SECRET is not configured: rejecting");
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        if (!verifier.verify(body, signature)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        return accept(NolioWebhookEvent.parse(body));
    }

    @PostMapping("/api/integration/nolio/webhook/{appId}")
    public ResponseEntity<Void> receivePersonal(@PathVariable String appId,
                                                @RequestHeader(value = "Webhook-Signature", required = false) String signature,
                                                @RequestBody(required = false) byte[] body) {
        NolioPersonalApp app = personalAppRepository.findById(appId).orElse(null);
        // Same answer for an unknown app and a bad signature: the URL must not reveal which ids exist.
        if (app == null || !verifier.verify(app.getWebhookSecret(), body, signature)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        NolioWebhookEvent event = NolioWebhookEvent.parse(body);
        return accept(event == null ? null : event.ownedBy(app.getUserId()));
    }

    private ResponseEntity<Void> accept(NolioWebhookEvent event) {
        if (event == null) {
            return ResponseEntity.badRequest().build();
        }
        dispatcher.dispatchAsync(event);
        return ResponseEntity.ok().build();
    }
}
