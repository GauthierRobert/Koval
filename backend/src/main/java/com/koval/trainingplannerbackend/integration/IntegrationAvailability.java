package com.koval.trainingplannerbackend.integration;

/**
 * Which third-party connections this server can actually perform. A provider whose OAuth client
 * credentials are missing from the environment is reported {@code false}, so the Connected apps
 * panel shows it as unavailable instead of offering a Connect button that can only fail.
 *
 * @param nolioSharedApp Koval's own Nolio partner app is configured. When false, Nolio still works
 *                       through the user's personal API app.
 * @param zwiftAccount   linking a Zwift account is possible. Zwift has no public API, so this stays
 *                       false; Zwift workouts go through .zwo files.
 */
public record IntegrationAvailability(
        boolean strava,
        boolean google,
        boolean garmin,
        boolean polar,
        boolean coros,
        boolean wahoo,
        boolean suunto,
        boolean nolioSharedApp,
        boolean zwiftAccount
) {}
