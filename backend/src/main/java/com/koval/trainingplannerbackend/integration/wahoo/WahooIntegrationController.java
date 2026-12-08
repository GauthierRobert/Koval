package com.koval.trainingplannerbackend.integration.wahoo;

import com.koval.trainingplannerbackend.auth.OAuthStateSigner;
import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserResponseMapper;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.integration.activity.SyncResult;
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
 * Wahoo account linking, history import and the auto-push switch for planned workouts. Workout
 * summaries are pushed to {@link WahooWebhookController}.
 */
@RestController
@RequestMapping("/api/integration/wahoo")
public class WahooIntegrationController {

    private final WahooOAuthService oauthService;
    private final WahooConnectionService connectionService;
    private final WahooActivitySyncService syncService;
    private final UserResponseMapper userResponseMapper;
    private final OAuthStateSigner stateSigner;

    public WahooIntegrationController(WahooOAuthService oauthService,
                                      WahooConnectionService connectionService,
                                      WahooActivitySyncService syncService,
                                      UserResponseMapper userResponseMapper,
                                      OAuthStateSigner stateSigner) {
        this.oauthService = oauthService;
        this.connectionService = connectionService;
        this.syncService = syncService;
        this.userResponseMapper = userResponseMapper;
        this.stateSigner = stateSigner;
    }

    @GetMapping("/auth")
    public ResponseEntity<Map<String, String>> getAuthUrl() {
        if (!oauthService.isConfigured()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Wahoo integration is not configured"));
        }
        String state = stateSigner.sign(SecurityUtils.getCurrentUserId());
        return ResponseEntity.ok(Map.of("authUrl", oauthService.getAuthorizationUrl(state)));
    }

    /** Completes the link; {@code state} must be the signed value issued to the same user. */
    @PostMapping("/callback")
    public ResponseEntity<Map<String, Object>> handleCallback(@RequestParam("code") String code,
                                                              @RequestParam("state") String state) {
        String userId = SecurityUtils.getCurrentUserId();
        boolean validState = stateSigner.verify(state).map(userId::equals).orElse(false);
        if (!validState) {
            throw new ValidationException("Invalid or expired OAuth state", "INVALID_OAUTH_STATE");
        }
        User user = connectionService.connect(userId, code);
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }

    /** Imports the last 30 days of Wahoo workouts. Idempotent. */
    @PostMapping("/import-history")
    public ResponseEntity<SyncResult> importHistory() {
        return ResponseEntity.ok(syncService.importHistory(SecurityUtils.getCurrentUserId()));
    }

    /** Switches the auto-push of planned cycling and running workouts to Wahoo. */
    @PutMapping("/auto-push")
    public ResponseEntity<Map<String, Object>> setAutoPush(@RequestBody Map<String, Boolean> body) {
        User user = connectionService.setAutoPush(SecurityUtils.getCurrentUserId(),
                Boolean.TRUE.equals(body.get("enabled")));
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }

    // Disconnect: DELETE /api/integration/wahoo is served by IntegrationConnectionController.
}
