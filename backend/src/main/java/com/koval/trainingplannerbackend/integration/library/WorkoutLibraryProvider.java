package com.koval.trainingplannerbackend.integration.library;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.training.model.Training;

/**
 * A connected app that can take a workout without a date: it lands in the app's own workout
 * library (Garmin workouts, Wahoo plans, Suunto guides), from where the athlete starts it on the
 * device or plans it in the app. The calendar counterpart is
 * {@link com.koval.trainingplannerbackend.integration.sync.WorkoutSyncProvider}.
 *
 * <p>Implementations are Spring beans discovered by {@link WorkoutLibraryService}. Throw on
 * failure, with a message the athlete can act on.
 */
public interface WorkoutLibraryProvider {

    /** Same id as the app's calendar sync provider ({@code garmin}, {@code wahoo}, {@code suunto}). */
    String providerId();

    boolean isConnected(User athlete);

    /** False when the app cannot take this workout (e.g. a swim on Wahoo). */
    boolean supports(Training training);

    /**
     * Saves the workout in the app's library: updates {@code existingRef} (sent earlier) when the
     * app still has it, else creates it. Returns the app's reference to keep for the next send.
     */
    String save(User athlete, Training training, String existingRef);
}
