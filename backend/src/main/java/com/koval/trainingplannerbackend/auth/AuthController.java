package com.koval.trainingplannerbackend.auth;

import com.koval.trainingplannerbackend.integration.polar.PolarApiClient;
import com.koval.trainingplannerbackend.integration.polar.PolarOAuthService;
import com.koval.trainingplannerbackend.integration.suunto.SuuntoApiClient;
import com.koval.trainingplannerbackend.integration.suunto.SuuntoOAuthService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.HashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private static final Logger log = LoggerFactory.getLogger(AuthController.class);

    private final StravaOAuthService stravaOAuthService;
    private final GoogleOAuthService googleOAuthService;
    private final PolarOAuthService polarOAuthService;
    private final PolarApiClient polarApiClient;
    private final SuuntoOAuthService suuntoOAuthService;
    private final SuuntoApiClient suuntoApiClient;
    private final UserService userService;
    private final AccountLinkingService accountLinkingService;
    private final UserResponseMapper userResponseMapper;
    private final UserRepository userRepository;
    private final Environment environment;
    private final MobileLoginCodeService mobileLoginCodeService;

    /**
     * How the Google mobile callback hands the session to the app: {@code token} puts the JWT in
     * the deep link (legacy app versions), {@code code} puts a single-use code the app exchanges
     * via {@code POST /api/auth/mobile/exchange}, so the JWT never appears in a URL.
     */
    @Value("${auth.mobile.deep-link-mode:token}")
    private String mobileDeepLinkMode;

    private final JwtService jwtService;
    private final AuthPrincipalService principalService;

    public AuthController(StravaOAuthService stravaOAuthService, GoogleOAuthService googleOAuthService,
            PolarOAuthService polarOAuthService, PolarApiClient polarApiClient,
            SuuntoOAuthService suuntoOAuthService, SuuntoApiClient suuntoApiClient,
            UserService userService, AccountLinkingService accountLinkingService,
            UserResponseMapper userResponseMapper, UserRepository userRepository,
            Environment environment, MobileLoginCodeService mobileLoginCodeService,
            JwtService jwtService, AuthPrincipalService principalService) {
        this.stravaOAuthService = stravaOAuthService;
        this.googleOAuthService = googleOAuthService;
        this.polarOAuthService = polarOAuthService;
        this.polarApiClient = polarApiClient;
        this.suuntoOAuthService = suuntoOAuthService;
        this.suuntoApiClient = suuntoApiClient;
        this.userService = userService;
        this.accountLinkingService = accountLinkingService;
        this.userResponseMapper = userResponseMapper;
        this.userRepository = userRepository;
        this.environment = environment;
        this.mobileLoginCodeService = mobileLoginCodeService;
        this.jwtService = jwtService;
        this.principalService = principalService;
    }

    // --- Strava OAuth ---

    @GetMapping("/strava")
    public ResponseEntity<Map<String, String>> getStravaAuthUrl(
            @RequestParam(required = false) String redirectUri) {
        Map<String, String> response = new HashMap<>();
        response.put("authUrl", stravaOAuthService.getAuthorizationUrl(redirectUri));
        return ResponseEntity.ok(response);
    }

    @GetMapping("/strava/callback")
    public ResponseEntity<Map<String, Object>> handleStravaCallback(@RequestParam String code) {
        try {
            StravaTokenResponse tokenResponse = stravaOAuthService.exchangeCodeForToken(code);

            User user = accountLinkingService.findOrCreateFromStrava(
                    tokenResponse.athleteId(),
                    tokenResponse.displayName(),
                    tokenResponse.profilePicture(),
                    tokenResponse.accessToken(),
                    tokenResponse.refreshToken(),
                    tokenResponse.expiresAt(),
                    tokenResponse.email());

            String jwt = generateJwtToken(user);

            Map<String, Object> response = new HashMap<>();
            response.put("token", jwt);
            response.put("user", userResponseMapper.userToMap(user));

            return ResponseEntity.ok(response);
        } catch (RuntimeException e) {
            log.warn("Strava authentication failed ({}): {}", e.getClass().getSimpleName(), e.getMessage(), e);
            Map<String, Object> error = new HashMap<>();
            error.put("error", "Authentication failed");  // details are logged, not returned
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(error);
        }
    }

    // --- Google OAuth ---

    @GetMapping("/google")
    public ResponseEntity<Map<String, String>> getGoogleAuthUrl(
            @RequestParam(required = false) String redirectUri) {
        Map<String, String> response = new HashMap<>();
        response.put("authUrl", googleOAuthService.getAuthorizationUrl(redirectUri));
        return ResponseEntity.ok(response);
    }

    @GetMapping("/google/callback")
    public ResponseEntity<Map<String, Object>> handleGoogleCallback(
            @RequestParam String code,
            @RequestParam(required = false) String redirectUri) {
        try {
            GoogleOAuthService.GoogleUserInfo googleUser = googleOAuthService.exchangeCodeAndGetUserInfo(code, redirectUri);

            User user = accountLinkingService.findOrCreateFromGoogle(
                    googleUser.getGoogleId(),
                    googleUser.getName(),
                    googleUser.getEmail(),
                    googleUser.getPicture(),
                    googleUser.isEmailVerified());

            String jwt = generateJwtToken(user);

            Map<String, Object> response = new HashMap<>();
            response.put("token", jwt);
            response.put("user", userResponseMapper.userToMap(user));

            return ResponseEntity.ok(response);
        } catch (RuntimeException e) {
            log.warn("Google authentication failed ({}): {}", e.getClass().getSimpleName(), e.getMessage(), e);
            Map<String, Object> error = new HashMap<>();
            error.put("error", "Authentication failed");  // details are logged, not returned
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(error);
        }
    }

    /**
     * Mobile OAuth callback: Google redirects here (HTTPS), we exchange the code
     * and redirect to the mobile deep link with the JWT token.
     */
    @GetMapping("/google/mobile-callback")
    public ResponseEntity<Void> handleGoogleMobileCallback(@RequestParam String code) {
        try {
            String serverCallbackUri = googleOAuthService.getMobileCallbackUri();
            GoogleOAuthService.GoogleUserInfo googleUser =
                    googleOAuthService.exchangeCodeAndGetUserInfo(code, serverCallbackUri);

            User user = accountLinkingService.findOrCreateFromGoogle(
                    googleUser.getGoogleId(),
                    googleUser.getName(),
                    googleUser.getEmail(),
                    googleUser.getPicture(),
                    googleUser.isEmailVerified());

            String deepLink = "code".equalsIgnoreCase(mobileDeepLinkMode)
                    ? "koval://auth/callback?code=" + mobileLoginCodeService.issue(user.getId())
                    : "koval://auth/callback?token=" + generateJwtToken(user);
            return ResponseEntity.status(HttpStatus.FOUND)
                    .header("Location", deepLink)
                    .build();
        } catch (RuntimeException e) {
            log.warn("Google mobile authentication failed ({}): {}", e.getClass().getSimpleName(), e.getMessage(), e);
            // Generic code only: exception messages can carry provider/internal details.
            String errorLink = "koval://auth/callback?error=authentication_failed";
            return ResponseEntity.status(HttpStatus.FOUND)
                    .header("Location", errorLink)
                    .build();
        }
    }

    /**
     * Mobile app exchanges the single-use code from the {@code koval://auth/callback?code=} deep link
     * for a JWT. Codes expire after {@code auth.mobile.code-ttl-seconds} and work exactly once.
     */
    @PostMapping("/mobile/exchange")
    public ResponseEntity<Map<String, Object>> exchangeMobileCode(@RequestBody MobileCodeExchangeRequest request) {
        return mobileLoginCodeService.redeem(request == null ? null : request.code())
                .flatMap(userRepository::findById)
                .<ResponseEntity<Map<String, Object>>>map(user -> {
                    Map<String, Object> response = new HashMap<>();
                    response.put("token", generateJwtToken(user));
                    response.put("user", userResponseMapper.userToMap(user));
                    return ResponseEntity.ok(response);
                })
                .orElseGet(() -> ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                        .body(Map.of("error", "invalid_code")));
    }

    public record MobileCodeExchangeRequest(String code) {}

    // --- Polar OAuth (primary login) ---

    @GetMapping("/polar")
    public ResponseEntity<Map<String, String>> getPolarAuthUrl() {
        if (!polarOAuthService.isConfigured()) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error", "Polar integration is not configured"));
        }
        Map<String, String> response = new HashMap<>();
        response.put("authUrl", polarOAuthService.getAuthorizationUrl("login"));
        return ResponseEntity.ok(response);
    }

    @GetMapping("/polar/callback")
    public ResponseEntity<Map<String, Object>> handlePolarCallback(@RequestParam String code) {
        try {
            PolarOAuthService.PolarTokenResponse tokens = polarOAuthService.exchangeCodeForToken(code);
            if (tokens.polarUserId() == null) {
                throw new IllegalStateException("Polar did not return a user id");
            }

            // Polar requires a one-time user registration before the profile endpoint is reachable.
            polarApiClient.registerUser(tokens.accessToken(), tokens.polarUserId());

            Map<String, Object> profile = polarApiClient.fetchUser(tokens.accessToken(), tokens.polarUserId());
            String first = (String) profile.get("first-name");
            String last = (String) profile.get("last-name");
            String displayName = ((first != null ? first : "") + " " + (last != null ? last : "")).trim();

            User user = accountLinkingService.findOrCreateFromPolar(
                    tokens.polarUserId(), displayName,
                    tokens.accessToken(), tokens.refreshToken(), tokens.expiresAt());

            String jwt = generateJwtToken(user);
            Map<String, Object> response = new HashMap<>();
            response.put("token", jwt);
            response.put("user", userResponseMapper.userToMap(user));
            return ResponseEntity.ok(response);
        } catch (RuntimeException e) {
            log.warn("Polar authentication failed ({}): {}", e.getClass().getSimpleName(), e.getMessage(), e);
            Map<String, Object> error = new HashMap<>();
            error.put("error", "Authentication failed");  // details are logged, not returned
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(error);
        }
    }

    // --- Suunto OAuth (primary login) ---

    @GetMapping("/suunto")
    public ResponseEntity<Map<String, String>> getSuuntoAuthUrl() {
        if (!suuntoOAuthService.isConfigured()) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error", "Suunto integration is not configured"));
        }
        Map<String, String> response = new HashMap<>();
        response.put("authUrl", suuntoOAuthService.getAuthorizationUrl("login"));
        return ResponseEntity.ok(response);
    }

    @GetMapping("/suunto/callback")
    public ResponseEntity<Map<String, Object>> handleSuuntoCallback(@RequestParam String code) {
        try {
            SuuntoOAuthService.SuuntoTokenResponse tokens = suuntoOAuthService.exchangeCodeForToken(code);
            if (tokens.suuntoUserId() == null) {
                throw new IllegalStateException("Suunto did not return a user id");
            }

            Map<String, Object> profile = suuntoApiClient.fetchUser(tokens.accessToken());
            String first = (String) profile.get("firstname");
            String last = (String) profile.get("lastname");
            String displayName = ((first != null ? first : "") + " " + (last != null ? last : "")).trim();

            User user = accountLinkingService.findOrCreateFromSuunto(
                    tokens.suuntoUserId(), displayName,
                    tokens.accessToken(), tokens.refreshToken(), tokens.expiresAt());

            String jwt = generateJwtToken(user);
            Map<String, Object> response = new HashMap<>();
            response.put("token", jwt);
            response.put("user", userResponseMapper.userToMap(user));
            return ResponseEntity.ok(response);
        } catch (RuntimeException e) {
            log.warn("Suunto authentication failed ({}): {}", e.getClass().getSimpleName(), e.getMessage(), e);
            Map<String, Object> error = new HashMap<>();
            error.put("error", "Authentication failed");  // details are logged, not returned
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(error);
        }
    }

    // --- DEV ONLY — login with arbitrary userId, no password ---

    public record DevLoginRequest(String userId, String displayName, UserRole role) {
    }

    @PostMapping("/dev/login")
    public ResponseEntity<Map<String, Object>> devLogin(@RequestBody DevLoginRequest request) {
        if (environment.acceptsProfiles(Profiles.of("prod"))) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
        }
        String userId = request.userId();
        if (userId == null || userId.isBlank()) {
            return ResponseEntity.badRequest().build();
        }

        User user = userRepository.findById(userId).orElseGet(() -> {
            User newUser = new User();
            newUser.setId(userId);
            newUser.setAuthProvider(AuthProvider.GOOGLE);
            newUser.setDisplayName(request.displayName() != null ? request.displayName() : userId);
            newUser.setRole(request.role() != null ? request.role() : UserRole.ATHLETE);
            newUser.setFtp(250);
            newUser.setPower3MinW(350);
            newUser.setPower12MinW(280);
            // CP and W' will be derived on first settings save; seed them so the chart works in dev:
            newUser.setCriticalPower(257);
            newUser.setWPrimeJ(16800);
            return userRepository.save(newUser);
        });

        String jwt = generateJwtToken(user);

        Map<String, Object> response = new HashMap<>();
        response.put("token", jwt);
        response.put("user", userResponseMapper.userToMap(user));
        return ResponseEntity.ok(response);
    }

    // --- Current User (authenticated via JwtAuthenticationFilter + SecurityConfig) ---

    @GetMapping("/me")
    public ResponseEntity<Map<String, Object>> getCurrentUser() {
        String userId = SecurityUtils.getCurrentUserId();
        User user = userService.getUserById(userId);
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }

    public record RoleRequest(UserRole role) {
    }

    @PostMapping("/role")
    public ResponseEntity<Map<String, Object>> setRole(@RequestBody RoleRequest request) {
        String userId = SecurityUtils.getCurrentUserId();
        User user = userService.setRole(userId, request.role());
        principalService.evictUser(userId);
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }

    public record SettingsRequest(@Positive Integer ftp, @Positive Integer weightKg, Integer functionalThresholdPace,
            Integer criticalSwimSpeed, Integer pace5k, Integer pace10k,
            Integer paceHalfMarathon, Integer paceMarathon,
            Integer vo2maxPower, Integer vo2maxPace,
            @Positive Integer power3MinW, @Positive Integer power12MinW,
            Map<String, Integer> customZoneReferenceValues,
            String aiPrePrompt, Boolean aiPrePromptEnabled) {
    }

    @PutMapping("/settings")
    public ResponseEntity<Map<String, Object>> updateSettings(@RequestBody @Valid SettingsRequest request) {
        String userId = SecurityUtils.getCurrentUserId();
        User user = userService.updateSettings(userId,
                request.ftp(), request.weightKg(), request.functionalThresholdPace(),
                request.criticalSwimSpeed(), request.pace5k(), request.pace10k(),
                request.paceHalfMarathon(), request.paceMarathon(),
                request.vo2maxPower(), request.vo2maxPace(),
                request.power3MinW(), request.power12MinW(),
                request.customZoneReferenceValues(),
                request.aiPrePrompt(), request.aiPrePromptEnabled());
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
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
        User user = accountLinkingService.unlinkNolioWrite(userId);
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

    private String generateJwtToken(User user) {
        return jwtService.issueSessionToken(user);
    }

    /**
     * Sign out everywhere: revokes every session and MCP token issued so far for the caller, then
     * returns a fresh session token for the current device.
     */
    @PostMapping("/logout-all")
    public ResponseEntity<Map<String, Object>> logoutAll() {
        String userId = SecurityUtils.getCurrentUserId();
        User user = userService.revokeAllTokens(userId);
        principalService.evictUser(userId);
        return ResponseEntity.ok(Map.of("token", generateJwtToken(user)));
    }

    public record ZoneReferenceRequest(String zoneSystemId, int value) {}

    @PatchMapping("/me/zone-reference")
    public ResponseEntity<Void> setZoneReference(@RequestBody ZoneReferenceRequest request) {
        String userId = SecurityUtils.getCurrentUserId();
        userService.setCustomZoneReference(userId, request.zoneSystemId(), request.value());
        return ResponseEntity.ok().build();
    }

    public record OnboardingRequest(UserRole role, @Positive Integer ftp, @Positive Integer weightKg,
            Integer criticalSwimSpeed, Integer functionalThresholdPace, Boolean cguAccepted) {
    }

    @PostMapping("/onboarding")
    public ResponseEntity<Map<String, Object>> completeOnboarding(@RequestBody @Valid OnboardingRequest request) {
        String userId = SecurityUtils.getCurrentUserId();
        User user = userService.completeOnboarding(userId, request.role(), request.ftp(), request.weightKg(),
                request.criticalSwimSpeed(), request.functionalThresholdPace(), request.cguAccepted());
        principalService.evictUser(userId);

        // Re-issue JWT with potentially updated role
        String jwt = generateJwtToken(user);
        Map<String, Object> response = new HashMap<>();
        response.put("token", jwt);
        response.put("user", userResponseMapper.userToMap(user));
        return ResponseEntity.ok(response);
    }

    @PostMapping("/cgu/accept")
    public ResponseEntity<Map<String, Object>> acceptCgu() {
        String userId = SecurityUtils.getCurrentUserId();
        User user = userService.acceptCgu(userId);
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }
}
