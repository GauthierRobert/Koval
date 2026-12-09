package com.koval.trainingplannerbackend.integration.wahoo;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncPayload;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncProvider;
import org.springframework.stereotype.Component;

import java.util.Optional;

/**
 * Wahoo adapter for the auto-sync framework: planned cycling and running workouts land on the
 * ELEMNT / KICKR / Wahoo app as plans scheduled on their day. Opt-in via the Wahoo auto-push switch.
 * Swims and bricks are skipped (Wahoo plans only exist for biking and running).
 */
@Component
public class WahooWorkoutSyncProvider implements WorkoutSyncProvider {

    public static final String PROVIDER_ID = "wahoo";

    private final WahooWorkoutPushService pushService;

    public WahooWorkoutSyncProvider(WahooWorkoutPushService pushService) {
        this.pushService = pushService;
    }

    @Override
    public String providerId() {
        return PROVIDER_ID;
    }

    @Override
    public boolean isConnected(User athlete) {
        return athlete.getWahooAccessToken() != null && athlete.getWahooUserId() != null;
    }

    @Override
    public boolean isEnabled(User athlete) {
        return Boolean.TRUE.equals(athlete.getWahooAutoPushWorkouts()) && isConnected(athlete);
    }

    @Override
    public boolean handles(WorkoutSyncPayload payload) {
        return WahooPlanBuilder.supports(payload.training());
    }

    @Override
    public Optional<String> push(User athlete, WorkoutSyncPayload payload) {
        if (payload.training() == null || payload.scheduledDate() == null) return Optional.empty();
        return pushService.push(athlete, payload);
    }

    @Override
    public Optional<String> update(User athlete, WorkoutSyncPayload payload, String externalRef) {
        if (payload.training() == null || payload.scheduledDate() == null) return Optional.empty();
        return pushService.update(athlete, payload, externalRef);
    }

    @Override
    public void delete(User athlete, WorkoutSyncPayload payload, String externalRef) {
        pushService.delete(athlete, externalRef);
    }
}
