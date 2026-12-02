package com.koval.trainingplannerbackend.integration.polar;

import com.koval.trainingplannerbackend.auth.AccountLinkingService;
import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserResponseMapper;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Endpoints exposed to the frontend for the Polar integration.
 * <ul>
 *   <li>{@code GET  /api/integration/polar/auth} — returns the Polar authorization URL.</li>
 *   <li>{@code POST /api/integration/polar/callback?code=...} — completes the OAuth flow.</li>
 *   <li>{@code POST /api/integration/polar/import-history} — pulls new completed exercises.</li>
 * </ul>
 * The AccessLink webhook receiver lives in {@link PolarWebhookController}.
 *
 * <p>There is intentionally no workout-push endpoint: the Polar AccessLink API is read-only for
 * training data and exposes no way to create planned workouts (training targets). Polar is an
 * import-only integration.
 */
@RestController
@RequestMapping("/api/integration/polar")
public class PolarIntegrationController {

    private final PolarOAuthService oauthService;
    private final PolarApiClient apiClient;
    private final PolarActivitySyncService syncService;
    private final AccountLinkingService accountLinkingService;
    private final UserResponseMapper userResponseMapper;

    public PolarIntegrationController(PolarOAuthService oauthService,
                                       PolarApiClient apiClient,
                                       PolarActivitySyncService syncService,
                                       AccountLinkingService accountLinkingService,
                                       UserResponseMapper userResponseMapper) {
        this.oauthService = oauthService;
        this.apiClient = apiClient;
        this.syncService = syncService;
        this.accountLinkingService = accountLinkingService;
        this.userResponseMapper = userResponseMapper;
    }

    @GetMapping("/auth")
    public ResponseEntity<Map<String, String>> getAuthUrl() {
        if (!oauthService.isConfigured()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Polar integration is not configured"));
        }
        String userId = SecurityUtils.getCurrentUserId();
        // Plain userId state — the frontend resends it to the backend on callback, so we don't
        // strictly need server-side state storage. Keep simple to mirror Garmin's flow.
        String authUrl = oauthService.getAuthorizationUrl(userId);
        return ResponseEntity.ok(Map.of("authUrl", authUrl));
    }

    @PostMapping("/callback")
    public ResponseEntity<Map<String, Object>> handleCallback(@RequestParam("code") String code) {
        String userId = SecurityUtils.getCurrentUserId();
        PolarOAuthService.PolarTokenResponse tokens = oauthService.exchangeCodeForToken(code);

        // Register the user in Polar AccessLink (idempotent — Polar returns 409 on re-register).
        apiClient.registerUser(tokens.accessToken(), userId);

        User user = accountLinkingService.linkPolar(userId, tokens.polarUserId(),
                tokens.accessToken(), tokens.refreshToken(), tokens.expiresAt());
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }

    @PostMapping("/import-history")
    public PolarActivitySyncService.SyncResult importHistory() {
        return syncService.importNewExercises(SecurityUtils.getCurrentUserId());
    }
}
