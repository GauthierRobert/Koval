package com.koval.trainingplannerbackend.auth;

import com.koval.trainingplannerbackend.integration.nolio.NolioConnectionService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/** Connect or disconnect additional providers on the signed-in user's account. */
@RestController
@RequestMapping("/api/auth")
public class AccountLinkController {

    private final StravaOAuthService stravaOAuthService;
    private final GoogleOAuthService googleOAuthService;
    private final AccountLinkingService accountLinkingService;
    private final UserResponseMapper userResponseMapper;
    private final NolioConnectionService nolioConnectionService;

    public AccountLinkController(StravaOAuthService stravaOAuthService, GoogleOAuthService googleOAuthService,
                                 AccountLinkingService accountLinkingService, UserResponseMapper userResponseMapper,
                                 NolioConnectionService nolioConnectionService) {
        this.nolioConnectionService = nolioConnectionService;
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

    @DeleteMapping("/link/garmin")
    public ResponseEntity<Map<String, Object>> unlinkGarmin() {
        String userId = SecurityUtils.getCurrentUserId();
        User user = accountLinkingService.unlinkGarmin(userId);
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }

    @DeleteMapping("/link/polar")
    public ResponseEntity<Map<String, Object>> unlinkPolar() {
        String userId = SecurityUtils.getCurrentUserId();
        User user = accountLinkingService.unlinkPolar(userId);
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }

    @DeleteMapping("/link/suunto")
    public ResponseEntity<Map<String, Object>> unlinkSuunto() {
        String userId = SecurityUtils.getCurrentUserId();
        User user = accountLinkingService.unlinkSuunto(userId);
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }

    @DeleteMapping("/link/zwift")
    public ResponseEntity<Map<String, Object>> unlinkZwift() {
        String userId = SecurityUtils.getCurrentUserId();
        User user = accountLinkingService.unlinkZwift(userId);
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }

    @DeleteMapping("/link/nolio-write")
    public ResponseEntity<Map<String, Object>> unlinkNolioWrite() {
        String userId = SecurityUtils.getCurrentUserId();
        User user = nolioConnectionService.disconnect(userId);
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }

    // --- Unlinking ---

    @DeleteMapping("/link/strava")
    public ResponseEntity<Map<String, Object>> unlinkStrava() {
        String userId = SecurityUtils.getCurrentUserId();
        User user = accountLinkingService.unlinkStrava(userId);
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }

    @DeleteMapping("/link/google")
    public ResponseEntity<Map<String, Object>> unlinkGoogle() {
        String userId = SecurityUtils.getCurrentUserId();
        User user = accountLinkingService.unlinkGoogle(userId);
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }
}
