package com.koval.trainingplannerbackend.integration.sync;

import com.koval.trainingplannerbackend.auth.User;

import java.util.Optional;

/**
 * Strategy for syncing a planned workout to an external service that has a calendar /
 * scheduled-workout concept (Garmin Connect, Suunto, Nolio...).
 *
 * <p>Implementations are auto-discovered as Spring beans by {@link WorkoutSyncDispatcher}, and run
 * off the request thread through {@link WorkoutSyncExecutor}. A provider is consulted only when
 * {@link #isEnabled(User)} returns {@code true}: the athlete connected it AND switched its auto-push on.
 * A connected provider with auto-push off only gets the workouts the athlete sends by hand
 * ({@link ManualWorkoutSyncService}); those copies are then kept up to date like the others.
 *
 * <p><b>Errors:</b> throw on failure, with a message the athlete could act on. The executor catches
 * it, stores the message on the {@link WorkoutSyncRecord} and schedules a retry. Do not swallow
 * errors here: a swallowed error can be neither shown nor retried.
 */
public interface WorkoutSyncProvider {

    /** Stable, lowercase id (e.g. {@code "garmin"}, {@code "nolio"}). Used as the record key. */
    String providerId();

    /** True when the athlete has connected the provider (whatever the auto-push switch says). */
    boolean isConnected(User athlete);

    /** True when the athlete has both connected the provider and opted in to auto-push. */
    boolean isEnabled(User athlete);

    /**
     * Whether this workout should go to the provider at all. A provider skips workouts that came
     * from itself (e.g. a planned training imported from Nolio is already in Nolio).
     */
    default boolean handles(WorkoutSyncPayload payload) {
        return true;
    }

    /**
     * A stable digest of what this provider would receive for the payload (its own mapped workout
     * and the date). When it matches the digest stored at the last successful sync, the executor
     * skips the update: the provider already holds this exact copy. Null (the default) means
     * "unknown", and every change event then re-sends the workout.
     */
    default String fingerprint(WorkoutSyncPayload payload) {
        return null;
    }

    /**
     * Create the workout on the provider, on {@link WorkoutSyncPayload#scheduledDate()}. Returns the
     * provider-assigned id, kept to update or delete it later; empty when the provider gave none.
     */
    Optional<String> push(User athlete, WorkoutSyncPayload payload);

    /**
     * Update an already-pushed workout. Default implementation deletes then re-creates, which
     * fits providers without a native update endpoint. Providers with patch support should
     * override and return the (possibly new) external ref.
     */
    default Optional<String> update(User athlete, WorkoutSyncPayload payload, String externalRef) {
        delete(athlete, payload, externalRef);
        return push(athlete, payload);
    }

    /** Delete the provider-side copy. Already gone counts as success; other failures throw. */
    void delete(User athlete, WorkoutSyncPayload payload, String externalRef);
}
