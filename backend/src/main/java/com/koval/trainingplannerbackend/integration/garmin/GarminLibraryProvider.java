package com.koval.trainingplannerbackend.integration.garmin;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.integration.library.WorkoutLibraryProvider;
import com.koval.trainingplannerbackend.training.model.Training;
import org.springframework.stereotype.Component;

/** Garmin Connect workout library: the workout is created without a calendar entry. */
@Component
public class GarminLibraryProvider implements WorkoutLibraryProvider {

    private final GarminTrainingTargetService trainingTargetService;

    public GarminLibraryProvider(GarminTrainingTargetService trainingTargetService) {
        this.trainingTargetService = trainingTargetService;
    }

    @Override
    public String providerId() {
        return GarminWorkoutSyncProvider.PROVIDER_ID;
    }

    @Override
    public boolean isConnected(User athlete) {
        return GarminOAuthService.isConnected(athlete);
    }

    @Override
    public boolean supports(Training training) {
        return training != null;
    }

    @Override
    public String save(User athlete, Training training, String existingRef) {
        return trainingTargetService.saveToLibrary(athlete, training, existingRef);
    }
}
