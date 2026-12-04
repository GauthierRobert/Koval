package com.koval.trainingplannerbackend.integration.coros;

import com.koval.trainingplannerbackend.auth.OAuthStateSigner;
import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserResponseMapper;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * COROS account linking, history import and disconnect. Activity pushes are received by
 * {@link CorosWebhookController}.
 */
@RestController
@RequestMapping("/api/integration/coros")
public class CorosIntegrationController {

    private final CorosOAuthService oauthService;
    private final CorosConnectionService connectionService;
    private final CorosActivitySyncService syncService;
    private final UserResponseMapper userResponseMapper;
    private final OAuthStateSigner stateSigner;

    public CorosIntegrationController(CorosOAuthService oauthService,
                                      CorosConnectionService connectionService,
                                      CorosActivitySyncService syncService,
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
            return ResponseEntity.badRequest().body(Map.of("error", "COROS integration is not configured"));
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

    /** Imports the last 30 days of COROS activities. Idempotent. */
    @PostMapping("/import-history")
    public ResponseEntity<CorosActivitySyncService.SyncResult> importHistory() {
        return ResponseEntity.ok(syncService.importHistory(SecurityUtils.getCurrentUserId()));
    }

    @DeleteMapping
    public ResponseEntity<Map<String, Object>> disconnect() {
        User user = connectionService.disconnect(SecurityUtils.getCurrentUserId());
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }
}
