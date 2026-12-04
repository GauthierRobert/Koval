package com.koval.trainingplannerbackend.integration.nolio.app;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.util.Optional;

/**
 * Decides which Nolio partner app a user's OAuth calls go through: their own app when they
 * registered one, otherwise Koval's shared app ({@code NOLIO_CLIENT_ID}/{@code NOLIO_CLIENT_SECRET}).
 * Tokens can only be refreshed by the app that issued them, so whatever changes the resolved
 * app for a user (saving or removing a personal app) must end their Nolio connection first.
 */
@Service
public class NolioCredentialsResolver {

    private final NolioPersonalAppRepository repository;
    private final String sharedClientId;
    private final String sharedClientSecret;

    public NolioCredentialsResolver(NolioPersonalAppRepository repository,
                                    @Value("${nolio.client-id:}") String sharedClientId,
                                    @Value("${nolio.client-secret:}") String sharedClientSecret) {
        this.repository = repository;
        this.sharedClientId = sharedClientId;
        this.sharedClientSecret = sharedClientSecret;
    }

    /** Koval's shared app, when its credentials are set. */
    public Optional<NolioAppCredentials> shared() {
        if (isBlank(sharedClientId) || isBlank(sharedClientSecret)) return Optional.empty();
        return Optional.of(new NolioAppCredentials(sharedClientId, sharedClientSecret, null));
    }

    /** The app this user's OAuth calls use: their own, else the shared one. */
    public Optional<NolioAppCredentials> forUser(String userId) {
        Optional<NolioAppCredentials> personal = repository.findByUserId(userId)
                .map(app -> new NolioAppCredentials(app.getClientId(), app.getClientSecret(), app.getId()));
        return personal.isPresent() ? personal : shared();
    }

    public boolean hasPersonalApp(String userId) {
        return userId != null && repository.existsByUserId(userId);
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
