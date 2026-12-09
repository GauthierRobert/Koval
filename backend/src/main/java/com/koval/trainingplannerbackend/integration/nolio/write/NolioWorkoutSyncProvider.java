package com.koval.trainingplannerbackend.integration.nolio.write;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncPayload;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncProvider;
import com.koval.trainingplannerbackend.training.model.Training;
import org.springframework.stereotype.Component;

import java.util.Optional;

/**
 * Nolio adapter for the calendar auto-sync: every workout on the athlete's Koval calendar
 * (self-scheduled, coach-assigned, from a plan or a joined club session) becomes a Nolio planned
 * training on the same day, and follows reschedules, edits and cancellations.
 * Opt-in via {@code user.nolioAutoSyncWorkouts}.
 *
 * <p>The {@code ptrn_} id is kept on the {@code WorkoutSyncRecord}; the planned-training webhook
 * looks it up there to skip the echo of our own push.
 */
@Component
public class NolioWorkoutSyncProvider implements WorkoutSyncProvider {

    public static final String PROVIDER_ID = "nolio";

    private final NolioPushService pushService;

    public NolioWorkoutSyncProvider(NolioPushService pushService) {
        this.pushService = pushService;
    }

    @Override
    public String providerId() {
        return PROVIDER_ID;
    }

    @Override
    public boolean isConnected(User athlete) {
        return NolioOAuthService.isConnected(athlete);
    }

    @Override
    public boolean isEnabled(User athlete) {
        return Boolean.TRUE.equals(athlete.getNolioAutoSyncWorkouts()) && isConnected(athlete);
    }

    /** A planned training imported from Nolio is already in Nolio: pushing it would duplicate it. */
    @Override
    public boolean handles(WorkoutSyncPayload payload) {
        Training training = payload.training();
        return training == null || !isImportedFromNolio(training);
    }

    static boolean isImportedFromNolio(Training training) {
        return training.getNolioRemoteId() != null && training.getNolioWorkoutId() == null;
    }

    @Override
    public Optional<String> push(User athlete, WorkoutSyncPayload payload) {
        return update(athlete, payload, null);
    }

    @Override
    public Optional<String> update(User athlete, WorkoutSyncPayload payload, String externalRef) {
        if (payload.training() == null || payload.scheduledDate() == null) return Optional.empty();
        return Optional.of(pushService.upsertPlanned(athlete, payload.training(), payload.scheduledDate(),
                payload.title(), payload.notes(), externalRef));
    }

    @Override
    public void delete(User athlete, WorkoutSyncPayload payload, String externalRef) {
        pushService.deletePlanned(athlete, externalRef);
    }
}
