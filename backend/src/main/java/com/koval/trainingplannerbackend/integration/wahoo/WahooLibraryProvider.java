package com.koval.trainingplannerbackend.integration.wahoo;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.integration.library.WorkoutLibraryProvider;
import com.koval.trainingplannerbackend.training.model.Training;
import org.springframework.stereotype.Component;

/** Wahoo plan library: rides and runs are sent as a plan, without a workout on a day. */
@Component
public class WahooLibraryProvider implements WorkoutLibraryProvider {

    private final WahooWorkoutPushService pushService;
    private final WahooWorkoutSyncProvider syncProvider;

    public WahooLibraryProvider(WahooWorkoutPushService pushService, WahooWorkoutSyncProvider syncProvider) {
        this.pushService = pushService;
        this.syncProvider = syncProvider;
    }

    @Override
    public String providerId() {
        return WahooWorkoutSyncProvider.PROVIDER_ID;
    }

    @Override
    public boolean isConnected(User athlete) {
        return syncProvider.isConnected(athlete);
    }

    @Override
    public boolean supports(Training training) {
        return WahooPlanBuilder.supports(training);
    }

    @Override
    public String save(User athlete, Training training, String existingRef) {
        return pushService.saveToLibrary(athlete, training, existingRef);
    }
}
