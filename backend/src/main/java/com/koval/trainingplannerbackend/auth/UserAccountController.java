package com.koval.trainingplannerbackend.auth;

import com.koval.trainingplannerbackend.training.zone.ZoneSystemService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.HashMap;
import java.util.Map;

/** The signed-in user's own account: profile, role, settings, onboarding, CGU, session revocation. */
@RestController
@RequestMapping("/api/auth")
public class UserAccountController {

    private final UserService userService;
    private final UserResponseMapper userResponseMapper;
    private final JwtService jwtService;
    private final AuthPrincipalService principalService;
    private final ZoneSystemService zoneSystemService;

    public UserAccountController(UserService userService, UserResponseMapper userResponseMapper,
                                 JwtService jwtService, AuthPrincipalService principalService,
                                 ZoneSystemService zoneSystemService) {
        this.userService = userService;
        this.userResponseMapper = userResponseMapper;
        this.jwtService = jwtService;
        this.principalService = principalService;
        this.zoneSystemService = zoneSystemService;
    }

    private String generateJwtToken(User user) {
        return jwtService.issueSessionToken(user);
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
            @Positive Integer maxHr, @Positive Integer lthr, @Positive Integer restingHr,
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
                new UserService.HeartRateReferences(request.maxHr(), request.lthr(), request.restingHr()),
                request.customZoneReferenceValues(),
                request.aiPrePrompt(), request.aiPrePromptEnabled());
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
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

    public record ZoneReferenceRequest(String zoneSystemId, @Positive int value) {}

    /** Stores the caller's reference value for a CUSTOM zone system they can access. */
    @PatchMapping("/me/zone-reference")
    public ResponseEntity<Void> setZoneReference(@RequestBody @Valid ZoneReferenceRequest request) {
        String userId = SecurityUtils.getCurrentUserId();
        zoneSystemService.requireCustomReferenceTarget(request.zoneSystemId(), userId);
        userService.setCustomZoneReference(userId, request.zoneSystemId(), request.value());
        return ResponseEntity.ok().build();
    }

    public record OnboardingRequest(UserRole role, @Positive Integer ftp, @Positive Integer weightKg,
            @Positive Integer criticalSwimSpeed, @Positive Integer functionalThresholdPace, Boolean cguAccepted) {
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
