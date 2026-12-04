package com.koval.trainingplannerbackend.integration.nolio.app;

/**
 * What the settings page shows about the user's own Nolio app. Secrets are never returned,
 * only whether they are stored. {@code redirectUri}, {@code scopes} and {@code webhookPath}
 * are what the user must enter in the Nolio portal; {@code webhookPath} is relative to the
 * API origin and null until an app is saved.
 */
public record NolioPersonalAppResponse(
        boolean configured,
        String clientId,
        boolean hasWebhookSecret,
        String webhookPath,
        String redirectUri,
        String scopes,
        boolean sharedAppAvailable
) {}
