package com.koval.trainingplannerbackend.integration.garmin;

import com.koval.trainingplannerbackend.auth.AccountLinkingService;
import com.koval.trainingplannerbackend.auth.IntegrationProvider;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncDispatcher;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Connects and disconnects a Koval user's Garmin account (OAuth 2.0 PKCE). Disconnecting also
 * deregisters the user at Garmin so it stops pushing their data.
 */
@Service
public class GarminConnectionService {

    private static final Logger log = LoggerFactory.getLogger(GarminConnectionService.class);

    private final GarminOAuthService oauthService;
    private final AccountLinkingService accountLinkingService;
    private final UserRepository userRepository;
    private final WorkoutSyncDispatcher workoutSyncDispatcher;

    public GarminConnectionService(GarminOAuthService oauthService,
                                   AccountLinkingService accountLinkingService,
                                   UserRepository userRepository,
                                   WorkoutSyncDispatcher workoutSyncDispatcher) {
        this.oauthService = oauthService;
        this.accountLinkingService = accountLinkingService;
        this.userRepository = userRepository;
        this.workoutSyncDispatcher = workoutSyncDispatcher;
    }

    /** Exchanges the code ({@code state} already verified by the caller) and links the account. */
    public User connect(String userId, String code, String state) {
        GarminOAuthService.GarminTokenResponse tokens = oauthService.exchangeCodeForToken(code, state);
        String garminUserId = oauthService.fetchGarminUserId(tokens.accessToken());
        return accountLinkingService.linkGarmin(userId, garminUserId,
                tokens.accessToken(), tokens.refreshToken(), tokens.expiresAt());
    }

    /**
     * Sign-in with Garmin: exchanges the code of a login state (see
     * {@link GarminOAuthService#newLoginState()}) and finds or creates the Koval account.
     */
    public User signIn(String code, String state) {
        if (!GarminOAuthService.isLoginState(state)) {
            throw new ValidationException("Invalid OAuth state", "INVALID_OAUTH_STATE");
        }
        GarminOAuthService.GarminTokenResponse tokens = oauthService.exchangeCodeForToken(code, state);
        String garminUserId = oauthService.fetchGarminUserId(tokens.accessToken());
        return accountLinkingService.findOrCreateFromGarmin(garminUserId,
                tokens.accessToken(), tokens.refreshToken(), tokens.expiresAt());
    }

    public User disconnect(String userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        // Before deregistering at Garmin: a Garmin-only account must keep its sign-in.
        accountLinkingService.requireAnotherSignInMethod(user, IntegrationProvider.GARMIN);
        if (GarminOAuthService.isConnected(user)) {
            try {
                oauthService.deregister(oauthService.ensureValidToken(user));
            } catch (RuntimeException e) {
                log.warn("Could not deregister Garmin user for {}: {}", userId, e.getMessage());
            }
        }
        return accountLinkingService.unlinkGarmin(userId);
    }

    public User setAutoPush(String userId, boolean enabled) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        if (enabled && !GarminOAuthService.isConnected(user)) {
            throw new ValidationException("Garmin is not connected for this user", "GARMIN_NOT_CONNECTED");
        }
        boolean switchedOn = enabled && !Boolean.TRUE.equals(user.getGarminAutoPushWorkouts());
        user.setGarminAutoPushWorkouts(enabled);
        User saved = userRepository.save(user);
        // Push the coming weeks at once instead of waiting for each workout to change.
        if (switchedOn) workoutSyncDispatcher.syncUpcomingAsync(userId, GarminWorkoutSyncProvider.PROVIDER_ID);
        return saved;
    }
}
