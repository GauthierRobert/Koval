package com.koval.trainingplannerbackend.integration.wahoo;

import com.koval.trainingplannerbackend.auth.AccountLinkingService;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncDispatcher;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Connects and disconnects a Koval user's Wahoo account (disconnecting revokes Koval's access at
 * Wahoo, which then deletes the upcoming workouts and plans Koval sent) and switches the
 * auto-push of planned workouts.
 */
@Service
public class WahooConnectionService {

    private static final Logger log = LoggerFactory.getLogger(WahooConnectionService.class);

    private final WahooOAuthService oauthService;
    private final WahooApiClient apiClient;
    private final AccountLinkingService accountLinkingService;
    private final UserRepository userRepository;
    private final WorkoutSyncDispatcher workoutSyncDispatcher;

    public WahooConnectionService(WahooOAuthService oauthService,
                                  WahooApiClient apiClient,
                                  AccountLinkingService accountLinkingService,
                                  UserRepository userRepository,
                                  WorkoutSyncDispatcher workoutSyncDispatcher) {
        this.oauthService = oauthService;
        this.apiClient = apiClient;
        this.accountLinkingService = accountLinkingService;
        this.userRepository = userRepository;
        this.workoutSyncDispatcher = workoutSyncDispatcher;
    }

    /** Exchanges the code (state already verified by the caller), reads the Wahoo user id and links the account. */
    public User connect(String userId, String code) {
        WahooOAuthService.WahooTokenResponse tokens = oauthService.exchangeCodeForToken(code);
        String wahooUserId = apiClient.getUserId(tokens.accessToken());
        return accountLinkingService.linkWahoo(userId, wahooUserId,
                tokens.accessToken(), tokens.refreshToken(), tokens.expiresAt());
    }

    /**
     * Switches the auto-push of planned workouts. Switching it on sends the coming weeks at once
     * instead of waiting for each workout to change.
     */
    public User setAutoPush(String userId, boolean enabled) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        if (enabled && user.getWahooUserId() == null) {
            throw new ValidationException("Wahoo is not connected for this user", "WAHOO_NOT_CONNECTED");
        }
        boolean switchedOn = enabled && !Boolean.TRUE.equals(user.getWahooAutoPushWorkouts());
        user.setWahooAutoPushWorkouts(enabled);
        User saved = userRepository.save(user);
        if (switchedOn) workoutSyncDispatcher.syncUpcomingAsync(userId, WahooWorkoutSyncProvider.PROVIDER_ID);
        return saved;
    }

    public User disconnect(String userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        if (user.getWahooAccessToken() != null) {
            try {
                oauthService.deauthorize(oauthService.ensureValidToken(user));
            } catch (RuntimeException e) {
                log.warn("Could not deauthorize Wahoo for {}: {}", userId, e.getMessage());
            }
        }
        return accountLinkingService.unlinkWahoo(userId);
    }
}
