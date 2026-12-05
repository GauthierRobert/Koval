package com.koval.trainingplannerbackend.integration.nolio.write;

import com.koval.trainingplannerbackend.auth.OAuthStateSigner;
import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.integration.nolio.NolioConnectionService;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncDispatcher;
import com.koval.trainingplannerbackend.training.model.Training;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Endpoints for the Nolio integration (API v2 partner app): OAuth connect/disconnect,
 * workout push and the user-level auto-sync toggle.
 */
@RestController
@RequestMapping("/api/integration/nolio")
public class NolioIntegrationController {

    private final NolioConnectionService connectionService;
    private final NolioPushService pushService;
    private final UserService userService;
    private final UserRepository userRepository;
    private final OAuthStateSigner stateSigner;
    private final WorkoutSyncDispatcher workoutSyncDispatcher;

    public NolioIntegrationController(NolioConnectionService connectionService,
                                      NolioPushService pushService,
                                      UserService userService,
                                      UserRepository userRepository,
                                      OAuthStateSigner stateSigner,
                                      WorkoutSyncDispatcher workoutSyncDispatcher) {
        this.connectionService = connectionService;
        this.pushService = pushService;
        this.userService = userService;
        this.userRepository = userRepository;
        this.stateSigner = stateSigner;
        this.workoutSyncDispatcher = workoutSyncDispatcher;
    }

    @GetMapping("/authorize")
    public ResponseEntity<Map<String, String>> authorize() {
        String userId = SecurityUtils.getCurrentUserId();
        String state = stateSigner.sign(userId);
        return ResponseEntity.ok(Map.of("authUrl", connectionService.authorizationUrl(userId, state)));
    }

    /**
     * Completes the OAuth flow; called by the frontend page at {@code NOLIO_REDIRECT_URI}
     * ({@code /auth/nolio/callback}). {@code state} carries our HMAC-signed userId (set in
     * /authorize). Unauthenticated in SecurityConfig: the state signature proves which user
     * started the flow.
     */
    @GetMapping("/callback")
    public ResponseEntity<Map<String, Object>> callback(@RequestParam String code,
                                                        @RequestParam String state) {
        String userId = stateSigner.verify(state)
                .orElseThrow(() -> new ValidationException("Invalid or expired OAuth state", "INVALID_OAUTH_STATE"));
        NolioConnectionService.Connection connection = connectionService.connect(userId, code);
        return ResponseEntity.ok(Map.of(
                "connected", true,
                "nolioUserId", connection.nolioUserId(),
                "canPushWorkouts", connection.canPushWorkouts()));
    }

    @DeleteMapping
    public ResponseEntity<Void> disconnect() {
        connectionService.disconnect(SecurityUtils.getCurrentUserId());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/workouts/{trainingId}/push")
    public Training pushWorkout(@PathVariable String trainingId) {
        return pushService.push(SecurityUtils.getCurrentUserId(), trainingId);
    }

    /**
     * {@code autoSyncWorkouts}: put the workouts of the athlete's Koval calendar on their Nolio
     * calendar. Switching it on pushes the next four weeks at once.
     */
    @PatchMapping("/settings")
    public ResponseEntity<Map<String, Object>> updateSettings(@RequestBody Map<String, Object> body) {
        User user = userService.getUserById(SecurityUtils.getCurrentUserId());
        if (body.get("autoSyncWorkouts") instanceof Boolean flag) {
            if (flag && !NolioOAuthService.isConnected(user)) {
                throw new ValidationException("Connect Nolio first.", "NOLIO_NOT_CONNECTED");
            }
            boolean switchedOn = flag && !Boolean.TRUE.equals(user.getNolioAutoSyncWorkouts());
            user.setNolioAutoSyncWorkouts(flag);
            userRepository.save(user);
            if (switchedOn) workoutSyncDispatcher.syncUpcomingAsync(user.getId(), NolioWorkoutSyncProvider.PROVIDER_ID);
        }
        return ResponseEntity.ok(Map.of("nolioAutoSyncWorkouts", Boolean.TRUE.equals(user.getNolioAutoSyncWorkouts())));
    }
}
