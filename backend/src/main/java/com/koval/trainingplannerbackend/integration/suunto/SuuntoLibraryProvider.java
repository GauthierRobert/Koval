package com.koval.trainingplannerbackend.integration.suunto;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.integration.library.WorkoutLibraryProvider;
import com.koval.trainingplannerbackend.training.model.Training;
import org.springframework.stereotype.Component;

/** Suunto: the workout is sent to the watch as a SuuntoPlus guide without a date. */
@Component
public class SuuntoLibraryProvider implements WorkoutLibraryProvider {

    private final SuuntoGuideService guideService;
    private final SuuntoWorkoutSyncProvider syncProvider;

    public SuuntoLibraryProvider(SuuntoGuideService guideService, SuuntoWorkoutSyncProvider syncProvider) {
        this.guideService = guideService;
        this.syncProvider = syncProvider;
    }

    @Override
    public String providerId() {
        return SuuntoWorkoutSyncProvider.PROVIDER_ID;
    }

    @Override
    public boolean isConnected(User athlete) {
        return syncProvider.isConnected(athlete);
    }

    @Override
    public boolean supports(Training training) {
        return training != null;
    }

    @Override
    public String save(User athlete, Training training, String existingRef) {
        return guideService.saveToLibrary(athlete, training, existingRef);
    }
}
