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
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.io.IOException;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Setter
@Getter
@Document(collection = "users")
public class User {
    // Getters and Setters
    @Id
    private String id;

    @Indexed(unique = true, sparse = true)
    private String stravaId;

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

    // Strava tokens for API access
    private String stravaAccessToken;
    private String stravaRefreshToken;
    private Long stravaTokenExpiresAt;
    private LocalDateTime stravaLastSyncAt;
    // When Strava was connected. Activities after this arrive via webhook; the manual
    // history import only backfills activities older than this. Null for legacy users
    // (falls back to createdAt).
    private LocalDateTime stravaLinkedAt;
    // Oldest boundary already covered by a manual history import — re-imports only
    // fetch activities older than this, so re-clicking a range never re-scans it.
    private LocalDateTime stravaOldestImportedAt;

    // Garmin Connect Developer Program (OAuth 2.0 PKCE). A connection only counts when a refresh
    // token is stored: links made with the retired OAuth 1.0a flow (access token + secret, no
    // refresh token) must reconnect once. garminAccessTokenSecret is kept only to clear it.
    @Indexed(unique = true, sparse = true)
    private String garminUserId;
    private String garminAccessToken;
    private String garminAccessTokenSecret;
    private String garminRefreshToken;
    private Long garminTokenExpiresAt;
    private LocalDateTime garminLastSyncAt;
    private Boolean garminAutoPushWorkouts = false;

    // Polar AccessLink (OAuth 2.0). polarUserId is the numeric id returned by Polar.
    @Indexed(unique = true, sparse = true)
    private String polarUserId;
    private String polarAccessToken;
    private String polarRefreshToken;
    private Long polarTokenExpiresAt;
    private LocalDateTime polarLastSyncAt;

    // Suunto Cloud API (OAuth 2.0). suuntoUserId is the username returned by Suunto.
    @Indexed(unique = true, sparse = true)
    private String suuntoUserId;
    private String suuntoAccessToken;
    private String suuntoRefreshToken;
    private Long suuntoTokenExpiresAt;
    private LocalDateTime suuntoLastSyncAt;
    private Boolean suuntoAutoPushWorkouts = false;

    // COROS Partner API (OAuth 2.0). corosOpenId is the per-user openId returned with the token.
    @Indexed(unique = true, sparse = true)
    private String corosOpenId;
    private String corosAccessToken;
    private String corosRefreshToken;
    private Long corosTokenExpiresAt;
    private LocalDateTime corosLastSyncAt;

    // Zwift tokens (unofficial API)
    @Indexed(unique = true, sparse = true)
    private String zwiftUserId;
    private String zwiftAccessToken;
    private String zwiftRefreshToken;
    private LocalDateTime zwiftLastSyncAt;
    private Boolean zwiftAutoSyncWorkouts = false;

    // Nolio direct OAuth tokens (workout push + inbound webhook sync)
    @Indexed(unique = true, sparse = true)
    private String nolioUserId;
    private String nolioAccessToken;
    private String nolioRefreshToken;
    private Long nolioTokenExpiresAt;
    private LocalDateTime nolioLastSyncAt;
    private Boolean nolioAutoSyncWorkouts = false;
    /**
     * Nolio API version the stored tokens were issued for. v1 tokens (null here) do not work on
     * API v2, so a connection only counts when this is 2: older links must reconnect once.
     */
    private Integer nolioApiVersion;

    public User() {
        this.createdAt = LocalDateTime.now();
    }

    // --- Third-party OAuth tokens: encrypted at rest by TokenCipher (fields hold the stored form) ---

    public String getStravaAccessToken() { return TokenCipher.open(stravaAccessToken); }
    public void setStravaAccessToken(String value) { this.stravaAccessToken = TokenCipher.seal(value); }

    public String getStravaRefreshToken() { return TokenCipher.open(stravaRefreshToken); }
    public void setStravaRefreshToken(String value) { this.stravaRefreshToken = TokenCipher.seal(value); }

    public String getGarminAccessToken() { return TokenCipher.open(garminAccessToken); }
    public void setGarminAccessToken(String value) { this.garminAccessToken = TokenCipher.seal(value); }

    public String getGarminAccessTokenSecret() { return TokenCipher.open(garminAccessTokenSecret); }
    public void setGarminAccessTokenSecret(String value) { this.garminAccessTokenSecret = TokenCipher.seal(value); }

    public String getGarminRefreshToken() { return TokenCipher.open(garminRefreshToken); }
    public void setGarminRefreshToken(String value) { this.garminRefreshToken = TokenCipher.seal(value); }

    public String getCorosAccessToken() { return TokenCipher.open(corosAccessToken); }
    public void setCorosAccessToken(String value) { this.corosAccessToken = TokenCipher.seal(value); }

    public String getCorosRefreshToken() { return TokenCipher.open(corosRefreshToken); }
    public void setCorosRefreshToken(String value) { this.corosRefreshToken = TokenCipher.seal(value); }

    public String getPolarAccessToken() { return TokenCipher.open(polarAccessToken); }
    public void setPolarAccessToken(String value) { this.polarAccessToken = TokenCipher.seal(value); }

    public String getPolarRefreshToken() { return TokenCipher.open(polarRefreshToken); }
    public void setPolarRefreshToken(String value) { this.polarRefreshToken = TokenCipher.seal(value); }

    public String getSuuntoAccessToken() { return TokenCipher.open(suuntoAccessToken); }
    public void setSuuntoAccessToken(String value) { this.suuntoAccessToken = TokenCipher.seal(value); }

    public String getSuuntoRefreshToken() { return TokenCipher.open(suuntoRefreshToken); }
    public void setSuuntoRefreshToken(String value) { this.suuntoRefreshToken = TokenCipher.seal(value); }

    public String getZwiftAccessToken() { return TokenCipher.open(zwiftAccessToken); }
    public void setZwiftAccessToken(String value) { this.zwiftAccessToken = TokenCipher.seal(value); }

    public String getZwiftRefreshToken() { return TokenCipher.open(zwiftRefreshToken); }
    public void setZwiftRefreshToken(String value) { this.zwiftRefreshToken = TokenCipher.seal(value); }

    public String getNolioAccessToken() { return TokenCipher.open(nolioAccessToken); }
    public void setNolioAccessToken(String value) { this.nolioAccessToken = TokenCipher.seal(value); }

    public String getNolioRefreshToken() { return TokenCipher.open(nolioRefreshToken); }
    public void setNolioRefreshToken(String value) { this.nolioRefreshToken = TokenCipher.seal(value); }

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

    // Helper methods
    public boolean isCoach() {
        return this.role == UserRole.COACH;
    }
}
