package com.koval.trainingplannerbackend.auth;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.JsonDeserializer;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.koval.trainingplannerbackend.notification.NotificationPreferences;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.io.IOException;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

@Setter
@Getter
@Document(collection = "users")
@CompoundIndexes({
        // Webhooks and sign-in find the user by the provider's id for them.
        @CompoundIndex(name = "connected_strava_id", def = "{'connectedAccounts.STRAVA.externalId': 1}", unique = true, sparse = true),
        @CompoundIndex(name = "connected_garmin_id", def = "{'connectedAccounts.GARMIN.externalId': 1}", unique = true, sparse = true),
        @CompoundIndex(name = "connected_polar_id", def = "{'connectedAccounts.POLAR.externalId': 1}", unique = true, sparse = true),
        @CompoundIndex(name = "connected_suunto_id", def = "{'connectedAccounts.SUUNTO.externalId': 1}", unique = true, sparse = true),
        @CompoundIndex(name = "connected_coros_id", def = "{'connectedAccounts.COROS.externalId': 1}", unique = true, sparse = true),
        @CompoundIndex(name = "connected_wahoo_id", def = "{'connectedAccounts.WAHOO.externalId': 1}", unique = true, sparse = true),
        @CompoundIndex(name = "connected_zwift_id", def = "{'connectedAccounts.ZWIFT.externalId': 1}", unique = true, sparse = true),
        @CompoundIndex(name = "connected_nolio_id", def = "{'connectedAccounts.NOLIO.externalId': 1}", unique = true, sparse = true)
})
public class User implements ProviderAccountAccessors {
    // Getters and Setters
    @Id
    private String id;

    @Indexed(unique = true, sparse = true)
    private String googleId;

    private AuthProvider authProvider;

    @Indexed
    private String email;

    /**
     * True only when {@link #email} was asserted as verified by an identity provider (Google
     * {@code verified_email}). Email-based account reconciliation requires this on both sides, so an
     * address typed by a user or reported unverified by a provider can never be used to land in, or
     * pull someone into, another account.
     */
    private Boolean emailVerified;

    /**
     * Bumped to revoke every JWT issued so far (sign out everywhere). Tokens carry the version they
     * were issued with in the {@code tv} claim; the auth filter rejects older ones.
     */
    private int tokenVersion;
    private String displayName;
    private String profilePicture;
    private UserRole role = UserRole.ATHLETE;

    /**
     * Anonymous public handle (e.g. {@code SwiftOtter-42}) shown wherever this user is visible
     * to others — coach dashboards listing athletes, club member lists, and every MCP tool
     * response. Real name/email never leave the backend except in the user's own profile
     * surface. Generated at account creation; backfilled lazily on first lookup for legacy users.
     */
    @Indexed(unique = true, sparse = true)
    private String alias;

    private Integer ftp;
    private Integer weightKg;
    private Double ctl = 0.0;
    private Double atl = 0.0;
    private Double tsb = 0.0;
    private LocalDateTime createdAt;
    private LocalDateTime lastLogin;

    /**
     * Third-party connections (tokens, provider user id, sync state), one entry per provider:
     * {@code connectedAccounts.STRAVA.externalId} etc. Read and written through
     * {@link ProviderAccountAccessors}. Documents written before this map existed hold flat fields
     * ({@code stravaId}, {@code garminAccessToken}...): {@link ConnectedAccountsMigration} moves them
     * here (they are not read before that).
     */
    private Map<IntegrationProvider, ConnectedAccount> connectedAccounts = new EnumMap<>(IntegrationProvider.class);

    public User() {
        this.createdAt = LocalDateTime.now();
    }

    @Override
    public ConnectedAccount connectedAccount(IntegrationProvider provider) {
        return connectedAccounts == null ? null : connectedAccounts.get(provider);
    }

    @Override
    public void updateConnectedAccount(IntegrationProvider provider, Consumer<ConnectedAccount> change) {
        if (connectedAccounts == null) connectedAccounts = new EnumMap<>(IntegrationProvider.class);
        ConnectedAccount account = connectedAccounts.computeIfAbsent(provider, p -> new ConnectedAccount());
        change.accept(account);
        if (account.isEmpty()) connectedAccounts.remove(provider);
    }

    /** Forgets everything stored for {@code provider} (tokens, id, sync state, switches). */
    public void disconnect(IntegrationProvider provider) {
        if (connectedAccounts != null) connectedAccounts.remove(provider);
    }

    private Integer functionalThresholdPace;
    private Integer criticalSwimSpeed;
    private Integer pace5k;
    private Integer pace10k;
    private Integer paceHalfMarathon;
    private Integer paceMarathon;
    private Integer vo2maxPower;   // Watts (VO2MAX_POWER reference)
    private Integer vo2maxPace;    // Seconds per km (VO2MAX_PACE reference)

    // Two-parameter CP test results (max avg power over 3 min and 12 min, in watts).
    // Stored as inputs; criticalPower and wPrimeJ are derived from them.
    private Integer power3MinW;
    private Integer power12MinW;
    private Integer criticalPower; // Watts — derived from the two-test linear model
    private Integer wPrimeJ;       // Joules — derived from the two-test linear model

    // Heart-rate references (bpm): drive HR zones and the heart-rate TSS fallback (hrTSS / TRIMP).
    private Integer maxHr;
    private Integer lthr;          // Lactate threshold heart rate
    private Integer restingHr;

    private Boolean needsOnboarding = false;

    private LocalDateTime cguAcceptedAt;
    private String cguVersion;

    private String aiPrePrompt;
    private Boolean aiPrePromptEnabled = false;

    private Map<String, Integer> customZoneReferenceValues = new HashMap<>();

    // Looked up by token on every device registration (findByFcmTokensContaining).
    @Indexed
    private List<String> fcmTokens = new ArrayList<>();

    private NotificationPreferences notificationPreferences = new NotificationPreferences();

    /** IANA time zone reported by the user's browser (e.g. {@code Europe/Brussels}); null until known. */
    private String timeZone;

    // Helper methods
    public boolean isCoach() {
        return this.role == UserRole.COACH;
    }
}
