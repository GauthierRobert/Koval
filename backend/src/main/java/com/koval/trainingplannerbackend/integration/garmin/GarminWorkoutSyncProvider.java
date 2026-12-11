package com.koval.trainingplannerbackend.integration.garmin;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncPayload;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncProvider;
import org.springframework.stereotype.Component;

import java.util.Optional;

/**
 * Garmin Connect adapter for the auto-sync framework: planned workouts become training targets
 * on the athlete's Garmin calendar. Opt-in via {@code user.garminAutoPushWorkouts}.
 */
@Component
public class GarminWorkoutSyncProvider implements WorkoutSyncProvider {

    public static final String PROVIDER_ID = "garmin";

    private final GarminTrainingTargetService trainingTargetService;

    public GarminWorkoutSyncProvider(GarminTrainingTargetService trainingTargetService) {
        this.trainingTargetService = trainingTargetService;
    }

    @Override
    public String providerId() {
        return PROVIDER_ID;
    }

    @Override
    public boolean isConnected(User athlete) {
        return GarminOAuthService.isConnected(athlete);
    }

    @Override
    public boolean isEnabled(User athlete) {
        return Boolean.TRUE.equals(athlete.getGarminAutoPushWorkouts()) && isConnected(athlete);
    }

    @Override
    public String fingerprint(WorkoutSyncPayload payload) {
        if (payload.training() == null || payload.scheduledDate() == null) return null;
        return trainingTargetService.fingerprint(payload.training(), payload.scheduledDate());
    }

    @Override
    public Optional<String> push(User athlete, WorkoutSyncPayload payload) {
        if (payload.training() == null || payload.scheduledDate() == null) return Optional.empty();
        return trainingTargetService.pushTraining(athlete, payload.training(), payload.scheduledDate());
    }

    @Override
    public Optional<String> update(User athlete, WorkoutSyncPayload payload, String externalRef) {
        if (payload.training() == null || payload.scheduledDate() == null) return Optional.empty();
        return trainingTargetService.updateTraining(athlete, payload.training(), payload.scheduledDate(), externalRef);
    }

    @Override
    public void delete(User athlete, WorkoutSyncPayload payload, String externalRef) {
        trainingTargetService.deleteTraining(athlete, externalRef);
    }
}
