package com.koval.trainingplannerbackend.integration.garmin;

import com.koval.trainingplannerbackend.auth.JwtService;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserResponseMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Sign-in with Garmin (OAuth 2.0 PKCE). Uses the same redirect URI as account linking
 * ({@code <frontend>/auth/garmin/callback}); the callback page tells the flows apart by the
 * {@code login.} prefix of the state.
 */
@RestController
@RequestMapping("/api/auth/garmin")
public class GarminLoginController {

    private static final Logger log = LoggerFactory.getLogger(GarminLoginController.class);

    private final GarminOAuthService oauthService;
    private final GarminConnectionService connectionService;
    private final JwtService jwtService;
    private final UserResponseMapper userResponseMapper;

    public GarminLoginController(GarminOAuthService oauthService,
                                 GarminConnectionService connectionService,
                                 JwtService jwtService,
                                 UserResponseMapper userResponseMapper) {
        this.oauthService = oauthService;
        this.connectionService = connectionService;
        this.jwtService = jwtService;
        this.userResponseMapper = userResponseMapper;
    }

    /** Authorization URL carrying a fresh {@code login.<nonce>} state, which the caller stores. */
    @GetMapping
    public ResponseEntity<Map<String, String>> getAuthUrl() {
        if (!oauthService.isConfigured()) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error", "Garmin integration is not configured"));
        }
        return ResponseEntity.ok(Map.of("authUrl",
                oauthService.getAuthorizationUrl(oauthService.newLoginState())));
    }

    @GetMapping("/callback")
    public ResponseEntity<Map<String, Object>> handleCallback(@RequestParam String code,
                                                              @RequestParam String state) {
        try {
            User user = connectionService.signIn(code, state);
            return ResponseEntity.ok(Map.of(
                    "token", jwtService.issueSessionToken(user),
                    "user", userResponseMapper.userToMap(user)));
        } catch (RuntimeException e) {
            log.warn("Garmin authentication failed ({}): {}", e.getClass().getSimpleName(), e.getMessage(), e);
            // Details are logged, not returned.
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", "Authentication failed"));
        }
    }
}
