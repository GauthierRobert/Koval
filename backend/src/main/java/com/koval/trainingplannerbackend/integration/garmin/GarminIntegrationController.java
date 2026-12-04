package com.koval.trainingplannerbackend.integration.garmin;

import com.koval.trainingplannerbackend.auth.OAuthStateSigner;
import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserResponseMapper;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Garmin Connect account linking (OAuth 2.0 PKCE), history backfill and workout auto-push.
 * Push notifications are received by {@link GarminWebhookController}.
 */
@RestController
@RequestMapping("/api/integration/garmin")
public class GarminIntegrationController {

    private final GarminOAuthService oauthService;
    private final GarminConnectionService connectionService;
    private final GarminActivitySyncService syncService;
    private final UserResponseMapper userResponseMapper;
    private final OAuthStateSigner stateSigner;

    public GarminIntegrationController(GarminOAuthService oauthService,
                                       GarminConnectionService connectionService,
                                       GarminActivitySyncService syncService,
                                       UserResponseMapper userResponseMapper,
                                       OAuthStateSigner stateSigner) {
        this.oauthService = oauthService;
        this.connectionService = connectionService;
        this.syncService = syncService;
        this.userResponseMapper = userResponseMapper;
        this.stateSigner = stateSigner;
    }

    /** Returns the Garmin authorization URL, carrying a state signed for the caller. */
    @GetMapping("/auth")
    public ResponseEntity<Map<String, String>> getAuthUrl() {
        if (!oauthService.isConfigured()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Garmin integration is not configured"));
        }
        String state = stateSigner.sign(SecurityUtils.getCurrentUserId());
        return ResponseEntity.ok(Map.of("authUrl", oauthService.getAuthorizationUrl(state)));
    }

    /**
     * Completes the link. {@code state} must be the signed value issued by {@link #getAuthUrl()}
     * to the same user: it binds the code to the caller and re-derives the PKCE verifier.
     */
    @PostMapping("/callback")
    public ResponseEntity<Map<String, Object>> handleCallback(@RequestParam("code") String code,
                                                              @RequestParam("state") String state) {
        String userId = SecurityUtils.getCurrentUserId();
        boolean validState = stateSigner.verify(state).map(userId::equals).orElse(false);
        if (!validState) {
            throw new ValidationException("Invalid or expired OAuth state", "INVALID_OAUTH_STATE");
        }
        User user = connectionService.connect(userId, code, state);
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }

    /**
     * Asks Garmin to re-send the last 30 days of activities; they arrive through the webhook.
     * Returns 202 when Garmin accepted the request, 409 when it refused (e.g. tier without history).
     */
    @PostMapping("/import-history")
    public ResponseEntity<GarminActivitySyncService.BackfillResult> importHistory() {
        GarminActivitySyncService.BackfillResult result =
                syncService.requestHistoryBackfill(SecurityUtils.getCurrentUserId());
        return ResponseEntity.status(result.accepted() ? HttpStatus.ACCEPTED : HttpStatus.CONFLICT).body(result);
    }

    /** Disconnects Garmin: deregisters the user at Garmin (best effort) and clears the stored tokens. */
    @DeleteMapping
    public ResponseEntity<Map<String, Object>> disconnect() {
        User user = connectionService.disconnect(SecurityUtils.getCurrentUserId());
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }

    /** Toggle auto-push of scheduled workouts to Garmin Connect. */
    @PutMapping("/auto-push")
    public ResponseEntity<Map<String, Object>> setAutoPush(@RequestBody Map<String, Boolean> body) {
        User user = connectionService.setAutoPush(SecurityUtils.getCurrentUserId(),
                Boolean.TRUE.equals(body.get("enabled")));
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }
}
