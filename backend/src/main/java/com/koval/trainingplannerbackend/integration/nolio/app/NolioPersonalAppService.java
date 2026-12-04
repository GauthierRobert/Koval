package com.koval.trainingplannerbackend.integration.nolio.app;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.integration.nolio.NolioConnectionService;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioOAuthService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;

/**
 * Manages the user's own Nolio partner app. Tokens only refresh on the app that issued them,
 * so switching apps (adding one, changing its client id, removing it) disconnects Nolio first;
 * the user then reconnects through the new app. Rotating a secret of the same app keeps the
 * connection.
 */
@Service
public class NolioPersonalAppService {

    private static final Logger log = LoggerFactory.getLogger(NolioPersonalAppService.class);
    private static final String WEBHOOK_PATH = "/api/integration/nolio/webhook/";
    private static final SecureRandom RANDOM = new SecureRandom();

    private final NolioPersonalAppRepository repository;
    private final NolioCredentialsResolver credentialsResolver;
    private final NolioConnectionService connectionService;
    private final NolioOAuthService oauthService;
    private final UserService userService;

    public NolioPersonalAppService(NolioPersonalAppRepository repository,
                                   NolioCredentialsResolver credentialsResolver,
                                   NolioConnectionService connectionService,
                                   NolioOAuthService oauthService,
                                   UserService userService) {
        this.repository = repository;
        this.credentialsResolver = credentialsResolver;
        this.connectionService = connectionService;
        this.oauthService = oauthService;
        this.userService = userService;
    }

    public NolioPersonalAppResponse get(String userId) {
        return toResponse(repository.findByUserId(userId));
    }

    public NolioPersonalAppResponse save(String userId, SaveNolioPersonalAppRequest request) {
        Optional<NolioPersonalApp> existing = repository.findByUserId(userId);
        String clientId = request.clientId().trim();
        String clientSecret = trimToNull(request.clientSecret());
        String webhookSecret = trimToNull(request.webhookSecret());
        if (existing.isEmpty() && clientSecret == null) {
            throw new ValidationException("The client secret of your Nolio app is required.", "NOLIO_CLIENT_SECRET_REQUIRED");
        }

        boolean switchesApp = existing.map(app -> !app.getClientId().equals(clientId)).orElse(true);
        if (switchesApp) {
            disconnectIfConnected(userId);
        }

        NolioPersonalApp app = existing.orElseGet(() -> newApp(userId));
        app.setClientId(clientId);
        if (clientSecret != null) app.setClientSecret(clientSecret);
        if (webhookSecret != null) app.setWebhookSecret(webhookSecret);
        app.setUpdatedAt(Instant.now());
        return toResponse(Optional.of(repository.save(app)));
    }

    public NolioPersonalAppResponse delete(String userId) {
        repository.findByUserId(userId).ifPresent(app -> {
            disconnectIfConnected(userId);
            repository.delete(app);
            log.info("User {} removed their own Nolio app", userId);
        });
        return toResponse(Optional.empty());
    }

    /** Revokes the current grant while the app that issued it is still the resolved one. */
    private void disconnectIfConnected(String userId) {
        User user = userService.getUserById(userId);
        if (user.getNolioAccessToken() != null) {
            connectionService.disconnect(userId);
            log.info("User {} switched Nolio app: previous connection ended", userId);
        }
    }

    private static NolioPersonalApp newApp(String userId) {
        NolioPersonalApp app = new NolioPersonalApp();
        app.setId(randomId());
        app.setUserId(userId);
        app.setCreatedAt(Instant.now());
        return app;
    }

    /** 128 random bits, URL-safe: the id is the only secret part of the webhook URL. */
    private static String randomId() {
        byte[] bytes = new byte[16];
        RANDOM.nextBytes(bytes);
        return "napp_" + Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private NolioPersonalAppResponse toResponse(Optional<NolioPersonalApp> app) {
        return new NolioPersonalAppResponse(
                app.isPresent(),
                app.map(NolioPersonalApp::getClientId).orElse(null),
                app.map(NolioPersonalApp::hasWebhookSecret).orElse(false),
                app.map(a -> WEBHOOK_PATH + a.getId()).orElse(null),
                oauthService.redirectUri(),
                oauthService.scope(),
                credentialsResolver.shared().isPresent());
    }

    private static String trimToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
