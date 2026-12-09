package com.koval.trainingplannerbackend.integration.suunto;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncPayload;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncProvider;
import org.springframework.stereotype.Component;

import java.util.Optional;

/**
 * Suunto adapter for the auto-sync framework: planned workouts land on the watch as
 * SuuntoPlus guides. Opt-in via {@code user.suuntoAutoPushWorkouts}.
 */
@Component
public class SuuntoWorkoutSyncProvider implements WorkoutSyncProvider {

    public static final String PROVIDER_ID = "suunto";

    private final SuuntoGuideService guideService;

    public SuuntoWorkoutSyncProvider(SuuntoGuideService guideService) {
        this.guideService = guideService;
    }

    @Override
    public String providerId() {
        return PROVIDER_ID;
    }

    @Override
    public boolean isConnected(User athlete) {
        return athlete.getSuuntoAccessToken() != null && athlete.getSuuntoUserId() != null;
    }

    @Override
    public boolean isEnabled(User athlete) {
        return Boolean.TRUE.equals(athlete.getSuuntoAutoPushWorkouts()) && isConnected(athlete);
    }

    @Override
    public Optional<String> push(User athlete, WorkoutSyncPayload payload) {
        if (payload.training() == null || payload.scheduledDate() == null) return Optional.empty();
        return guideService.pushTraining(athlete, payload.training(), payload.scheduledDate(), payload.sourceId());
    }

    @Override
    public Optional<String> update(User athlete, WorkoutSyncPayload payload, String externalRef) {
        if (payload.training() == null || payload.scheduledDate() == null) return Optional.empty();
        return guideService.updateTraining(athlete, payload.training(), payload.scheduledDate(),
                payload.sourceId(), externalRef);
    }

    @Override
    public void delete(User athlete, WorkoutSyncPayload payload, String externalRef) {
        guideService.deleteTraining(athlete, externalRef);
    }
}
