package com.koval.trainingplannerbackend.integration.polar;

import com.koval.trainingplannerbackend.integration.activity.SyncResult;
import com.koval.trainingplannerbackend.auth.AccountLinkingService;
import com.koval.trainingplannerbackend.auth.OAuthStateSigner;
import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserResponseMapper;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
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
 *   <li>{@code POST /api/integration/polar/callback?code=...&state=...} — completes the OAuth flow.</li>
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
    private final OAuthStateSigner stateSigner;

    public PolarIntegrationController(PolarOAuthService oauthService,
                                       PolarApiClient apiClient,
                                       PolarActivitySyncService syncService,
                                       AccountLinkingService accountLinkingService,
                                       UserResponseMapper userResponseMapper,
                                       OAuthStateSigner stateSigner) {
        this.oauthService = oauthService;
        this.apiClient = apiClient;
        this.syncService = syncService;
        this.accountLinkingService = accountLinkingService;
        this.userResponseMapper = userResponseMapper;
        this.stateSigner = stateSigner;
    }

    @GetMapping("/auth")
    public ResponseEntity<Map<String, String>> getAuthUrl() {
        if (!oauthService.isConfigured()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Polar integration is not configured"));
        }
        String userId = SecurityUtils.getCurrentUserId();
        // HMAC-signed state bound to the caller; the frontend forwards it to /callback.
        String authUrl = oauthService.getAuthorizationUrl(stateSigner.sign(userId));
        return ResponseEntity.ok(Map.of("authUrl", authUrl));
    }

    /**
     * Completes the link. {@code state} must be the signed value issued by {@link #getAuthUrl()}
     * to the same user: without it, a victim lured to the callback URL with an attacker's
     * authorization code would get the attacker's Polar account linked to theirs.
     */
    @PostMapping("/callback")
    public ResponseEntity<Map<String, Object>> handleCallback(@RequestParam("code") String code,
                                                              @RequestParam("state") String state) {
        String userId = SecurityUtils.getCurrentUserId();
        requireStateFor(userId, state);
        PolarOAuthService.PolarTokenResponse tokens = oauthService.exchangeCodeForToken(code);

        // Register the user in Polar AccessLink (idempotent — Polar returns 409 on re-register).
        apiClient.registerUser(tokens.accessToken(), userId);

        User user = accountLinkingService.linkPolar(userId, tokens.polarUserId(),
                tokens.accessToken(), tokens.refreshToken(), tokens.expiresAt());
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }

    private void requireStateFor(String userId, String state) {
        boolean valid = stateSigner.verify(state).map(userId::equals).orElse(false);
        if (!valid) {
            throw new ValidationException("Invalid or expired OAuth state", "INVALID_OAUTH_STATE");
        }
    }

    @PostMapping("/import-history")
    public SyncResult importHistory() {
        return syncService.importNewExercises(SecurityUtils.getCurrentUserId());
    }
}
