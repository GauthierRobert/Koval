package com.koval.trainingplannerbackend.auth;

import com.koval.trainingplannerbackend.integration.IntegrationDisconnectService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Connect or disconnect additional providers on the signed-in user's account. The per-provider
 * {@code DELETE /link/*} routes are deprecated aliases of {@code DELETE /api/integration/{provider}}
 * (same service, same response); Google is a sign-in identity, not an integration, and stays here.
 */
@RestController
@RequestMapping("/api/auth")
public class AccountLinkController {

    private final StravaOAuthService stravaOAuthService;
    private final GoogleOAuthService googleOAuthService;
    private final AccountLinkingService accountLinkingService;
    private final UserResponseMapper userResponseMapper;
    private final IntegrationDisconnectService disconnectService;

    public AccountLinkController(StravaOAuthService stravaOAuthService, GoogleOAuthService googleOAuthService,
                                 AccountLinkingService accountLinkingService, UserResponseMapper userResponseMapper,
                                 IntegrationDisconnectService disconnectService) {
        this.disconnectService = disconnectService;
        this.stravaOAuthService = stravaOAuthService;
        this.googleOAuthService = googleOAuthService;
        this.accountLinkingService = accountLinkingService;
        this.userResponseMapper = userResponseMapper;
    }

    // --- Account linking (authenticated user connects an additional provider) ---

    @PostMapping("/link/strava/callback")
    public ResponseEntity<Map<String, Object>> linkStrava(@RequestParam String code) {
        String userId = SecurityUtils.getCurrentUserId();
        StravaTokenResponse tokenResponse = stravaOAuthService.exchangeCodeForToken(code);
        User user = accountLinkingService.linkStrava(userId, tokenResponse.athleteId(),
                tokenResponse.accessToken(), tokenResponse.refreshToken(), tokenResponse.expiresAt());
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }

    @PostMapping("/link/google/callback")
    public ResponseEntity<Map<String, Object>> linkGoogle(
            @RequestParam String code,
            @RequestParam(required = false) String redirectUri) {
        String userId = SecurityUtils.getCurrentUserId();
        GoogleOAuthService.GoogleUserInfo googleUser = googleOAuthService.exchangeCodeAndGetUserInfo(code, redirectUri);
        User user = accountLinkingService.linkGoogle(userId, googleUser.getGoogleId(), googleUser.getEmail(),
                googleUser.isEmailVerified());
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }

    /** @deprecated use {@code DELETE /api/integration/polar}. */
    @Deprecated
    @DeleteMapping("/link/polar")
    public ResponseEntity<Map<String, Object>> unlinkPolar() {
        return disconnect(IntegrationProvider.POLAR);
    }

    /** @deprecated use {@code DELETE /api/integration/suunto}. */
    @Deprecated
    @DeleteMapping("/link/suunto")
    public ResponseEntity<Map<String, Object>> unlinkSuunto() {
        return disconnect(IntegrationProvider.SUUNTO);
    }

    /** @deprecated use {@code DELETE /api/integration/zwift}. */
    @Deprecated
    @DeleteMapping("/link/zwift")
    public ResponseEntity<Map<String, Object>> unlinkZwift() {
        return disconnect(IntegrationProvider.ZWIFT);
    }

    /** @deprecated use {@code DELETE /api/integration/nolio}. */
    @Deprecated
    @DeleteMapping("/link/nolio-write")
    public ResponseEntity<Map<String, Object>> unlinkNolioWrite() {
        return disconnect(IntegrationProvider.NOLIO);
    }

    // --- Unlinking ---

    /** @deprecated use {@code DELETE /api/integration/strava}. */
    @Deprecated
    @DeleteMapping("/link/strava")
    public ResponseEntity<Map<String, Object>> unlinkStrava() {
        return disconnect(IntegrationProvider.STRAVA);
    }

    @DeleteMapping("/link/google")
    public ResponseEntity<Map<String, Object>> unlinkGoogle() {
        String userId = SecurityUtils.getCurrentUserId();
        User user = accountLinkingService.unlinkGoogle(userId);
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }

    private ResponseEntity<Map<String, Object>> disconnect(IntegrationProvider provider) {
        User user = disconnectService.disconnect(SecurityUtils.getCurrentUserId(), provider);
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }
}
