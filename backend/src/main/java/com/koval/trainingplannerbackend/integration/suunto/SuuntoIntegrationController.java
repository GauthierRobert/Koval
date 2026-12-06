package com.koval.trainingplannerbackend.integration.suunto;

import com.koval.trainingplannerbackend.integration.activity.SyncResult;
import com.koval.trainingplannerbackend.auth.AccountLinkingService;
import com.koval.trainingplannerbackend.auth.OAuthStateSigner;
import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.auth.UserResponseMapper;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncDispatcher;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Endpoints exposed to the frontend for the Suunto integration.
 * <ul>
 *   <li>{@code GET  /api/integration/suunto/auth} — returns the Suunto authorization URL.</li>
 *   <li>{@code POST /api/integration/suunto/callback?code=...&state=...} — completes the OAuth flow
 *       when the user links Suunto to an existing Koval account.</li>
 *   <li>{@code POST /api/integration/suunto/import-history} — backfills recent workouts.</li>
 *   <li>{@code PUT  /api/integration/suunto/auto-push} — toggles auto-push of scheduled
 *       workouts (delivered as SuuntoPlus guides).</li>
 * </ul>
 *
 * <p>This mirrors the Polar integration controller. Webhook-driven imports live in
 * {@link SuuntoWebhookController}.
 */
@RestController
@RequestMapping("/api/integration/suunto")
public class SuuntoIntegrationController {

    private static final Logger log = LoggerFactory.getLogger(SuuntoIntegrationController.class);

    private final SuuntoOAuthService oauthService;
    private final SuuntoActivitySyncService syncService;
    private final AccountLinkingService accountLinkingService;
    private final UserRepository userRepository;
    private final UserResponseMapper userResponseMapper;
    private final OAuthStateSigner stateSigner;
    private final WorkoutSyncDispatcher workoutSyncDispatcher;

    public SuuntoIntegrationController(SuuntoOAuthService oauthService,
                                        SuuntoActivitySyncService syncService,
                                        AccountLinkingService accountLinkingService,
                                        UserRepository userRepository,
                                        UserResponseMapper userResponseMapper,
                                        OAuthStateSigner stateSigner,
                                        WorkoutSyncDispatcher workoutSyncDispatcher) {
        this.oauthService = oauthService;
        this.syncService = syncService;
        this.accountLinkingService = accountLinkingService;
        this.userRepository = userRepository;
        this.userResponseMapper = userResponseMapper;
        this.stateSigner = stateSigner;
        this.workoutSyncDispatcher = workoutSyncDispatcher;
    }

    @GetMapping("/auth")
    public ResponseEntity<Map<String, String>> getAuthUrl() {
        if (!oauthService.isConfigured()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Suunto integration is not configured"));
        }
        String userId = SecurityUtils.getCurrentUserId();
        // HMAC-signed state bound to the caller; the frontend forwards it to /callback.
        String authUrl = oauthService.getAuthorizationUrl(stateSigner.sign(userId));
        return ResponseEntity.ok(Map.of("authUrl", authUrl));
    }

    /**
     * Completes the link. {@code state} must be the signed value issued by {@link #getAuthUrl()}
     * to the same user, so a victim lured to the callback with an attacker's authorization code
     * cannot get the attacker's Suunto account linked to theirs.
     */
    @PostMapping("/callback")
    public ResponseEntity<Map<String, Object>> handleCallback(@RequestParam("code") String code,
                                                              @RequestParam("state") String state) {
        String userId = SecurityUtils.getCurrentUserId();
        boolean validState = stateSigner.verify(state).map(userId::equals).orElse(false);
        if (!validState) {
            throw new ValidationException("Invalid or expired OAuth state", "INVALID_OAUTH_STATE");
        }
        SuuntoOAuthService.SuuntoTokenResponse tokens = oauthService.exchangeCodeForToken(code);
        if (tokens.suuntoUserId() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Suunto did not return a user id"));
        }
        User user = accountLinkingService.linkSuunto(userId, tokens.suuntoUserId(),
                tokens.accessToken(), tokens.refreshToken(), tokens.expiresAt());
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }

    /** Backfill recent Suunto workouts. Idempotent — already-imported workouts are skipped. */
    @PostMapping("/import-history")
    public ResponseEntity<SyncResult> importHistory() {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(syncService.importHistory(userId));
    }

    /** Toggle auto-push of scheduled workouts to Suunto. */
    @PutMapping("/auto-push")
    public ResponseEntity<Map<String, Object>> setAutoPush(@RequestBody Map<String, Boolean> body) {
        String userId = SecurityUtils.getCurrentUserId();
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        boolean enabled = Boolean.TRUE.equals(body.get("enabled"));
        if (enabled && user.getSuuntoUserId() == null) {
            return ResponseEntity.badRequest()
                    .body(Map.of("error", "Suunto is not connected for this user"));
        }
        boolean switchedOn = enabled && !Boolean.TRUE.equals(user.getSuuntoAutoPushWorkouts());
        user.setSuuntoAutoPushWorkouts(enabled);
        userRepository.save(user);
        // Push the coming weeks at once instead of waiting for each workout to change.
        if (switchedOn) workoutSyncDispatcher.syncUpcomingAsync(userId, SuuntoWorkoutSyncProvider.PROVIDER_ID);
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }
}
