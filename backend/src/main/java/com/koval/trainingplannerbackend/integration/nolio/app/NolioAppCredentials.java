package com.koval.trainingplannerbackend.integration.nolio.app;

/**
 * The partner app a Nolio OAuth call is made with: Koval's shared app ({@code personalAppId}
 * null) or a user's own app.
 */
public record NolioAppCredentials(String clientId, String clientSecret, String personalAppId) {

    public boolean isPersonal() {
        return personalAppId != null;
    }
}
