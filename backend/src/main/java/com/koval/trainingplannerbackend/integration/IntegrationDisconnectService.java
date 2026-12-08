package com.koval.trainingplannerbackend.integration;

import com.koval.trainingplannerbackend.auth.AccountLinkingService;
import com.koval.trainingplannerbackend.auth.IntegrationProvider;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.integration.coros.CorosConnectionService;
import com.koval.trainingplannerbackend.integration.garmin.GarminConnectionService;
import com.koval.trainingplannerbackend.integration.nolio.NolioConnectionService;
import com.koval.trainingplannerbackend.integration.wahoo.WahooConnectionService;
import org.springframework.stereotype.Service;

/**
 * Disconnects a connected app from the signed-in user's account, whatever the provider. Providers
 * with a revocation API are told first (Garmin deregistration, COROS, Wahoo and Nolio deauthorize, best
 * effort); then the provider's {@code connectedAccounts} entry is removed. Every disconnect endpoint
 * (the uniform {@code DELETE /api/integration/{provider}} and the deprecated per-provider ones)
 * goes through here.
 */
@Service
public class IntegrationDisconnectService {

    private final AccountLinkingService accountLinkingService;
    private final GarminConnectionService garminConnectionService;
    private final CorosConnectionService corosConnectionService;
    private final NolioConnectionService nolioConnectionService;
    private final WahooConnectionService wahooConnectionService;

    public IntegrationDisconnectService(AccountLinkingService accountLinkingService,
                                        GarminConnectionService garminConnectionService,
                                        CorosConnectionService corosConnectionService,
                                        NolioConnectionService nolioConnectionService,
                                        WahooConnectionService wahooConnectionService) {
        this.accountLinkingService = accountLinkingService;
        this.garminConnectionService = garminConnectionService;
        this.corosConnectionService = corosConnectionService;
        this.nolioConnectionService = nolioConnectionService;
        this.wahooConnectionService = wahooConnectionService;
    }

    /**
     * @return the updated user
     * @throws IllegalStateException when Strava is the account's only sign-in method
     */
    public User disconnect(String userId, IntegrationProvider provider) {
        return switch (provider) {
            case GARMIN -> garminConnectionService.disconnect(userId);
            case COROS -> corosConnectionService.disconnect(userId);
            case NOLIO -> nolioConnectionService.disconnect(userId);
            case WAHOO -> wahooConnectionService.disconnect(userId);
            case STRAVA, POLAR, SUUNTO, ZWIFT -> accountLinkingService.unlink(userId, provider);
        };
    }
}
