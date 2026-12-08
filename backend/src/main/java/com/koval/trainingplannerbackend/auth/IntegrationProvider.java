package com.koval.trainingplannerbackend.auth;

import java.util.Arrays;
import java.util.Locale;
import java.util.Optional;

/**
 * Third-party apps a Koval account can be connected to. The constant name is the key of the
 * provider's entry in {@link User#getConnectedAccounts()} (stored as {@code connectedAccounts.STRAVA}
 * etc.), so it must never be renamed; {@link #slug()} is the lowercase id used in API paths
 * ({@code DELETE /api/integration/{slug}}).
 */
public enum IntegrationProvider {
    STRAVA,
    GARMIN,
    POLAR,
    SUUNTO,
    COROS,
    WAHOO,
    ZWIFT,
    NOLIO;

    /** Lowercase path id, e.g. {@code strava}. */
    public String slug() {
        return name().toLowerCase(Locale.ROOT);
    }

    /** The provider whose {@link #slug()} is {@code slug} (case-insensitive), if any. */
    public static Optional<IntegrationProvider> fromSlug(String slug) {
        if (slug == null) return Optional.empty();
        return Arrays.stream(values()).filter(p -> p.slug().equalsIgnoreCase(slug.trim())).findFirst();
    }
}
