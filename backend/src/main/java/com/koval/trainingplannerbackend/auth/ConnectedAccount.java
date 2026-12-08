package com.koval.trainingplannerbackend.auth;

import lombok.Getter;
import lombok.Setter;

import java.time.LocalDateTime;

/**
 * One third-party connection of a {@link User} (Strava, Garmin, Polar, Suunto, COROS, Wahoo, Zwift, Nolio),
 * embedded in {@code users.connectedAccounts.<PROVIDER>}.
 *
 * <p>Tokens are encrypted at rest by {@link TokenCipher}: the fields hold the stored form and the
 * token getters/setters open/seal them. Plaintext tokens written before encryption was enabled are
 * read as-is and encrypted on the next save. Fields a provider does not use stay null (and are not
 * written to Mongo).
 */
@Getter
@Setter
public class ConnectedAccount {

    /** The provider's id for the user (Strava athlete id, Garmin user id, COROS openId, Nolio usr_ id...). */
    private String externalId;
    private String accessToken;
    private String refreshToken;
    /** OAuth 1.0a token secret (Garmin links made before OAuth 2.0); kept only so it can be cleared. */
    private String tokenSecret;
    /** Access token expiry, epoch seconds. */
    private Long expiresAt;
    /** Space-separated scopes granted, when the provider reports them. */
    private String scopes;
    /** When the connection was made (Strava: activities after it arrive by webhook). */
    private LocalDateTime connectedAt;
    private LocalDateTime lastSyncAt;
    /** Oldest boundary already covered by a manual history import (Strava). */
    private LocalDateTime oldestImportedAt;
    /** Calendar auto-push / auto-sync switch (Garmin, Suunto, Zwift, Nolio). */
    private Boolean autoSync;
    /** API version the tokens were issued for (Nolio: 2; older tokens must reconnect). */
    private Integer apiVersion;

    public String getAccessToken() { return TokenCipher.open(accessToken); }
    public void setAccessToken(String value) { this.accessToken = TokenCipher.seal(value); }

    public String getRefreshToken() { return TokenCipher.open(refreshToken); }
    public void setRefreshToken(String value) { this.refreshToken = TokenCipher.seal(value); }

    public String getTokenSecret() { return TokenCipher.open(tokenSecret); }
    public void setTokenSecret(String value) { this.tokenSecret = TokenCipher.seal(value); }

    /**
     * True when an access token is stored. Reads the stored (sealed) form without decrypting it, so
     * connection-status checks need neither the encryption key nor a cipher round trip.
     */
    public boolean hasAccessToken() { return accessToken != null; }

    /** True when a refresh token is stored; like {@link #hasAccessToken()}, nothing is decrypted. */
    public boolean hasRefreshToken() { return refreshToken != null; }

    /** Copies the token fields and their API version (stored form, no re-encryption) from {@code other}. */
    public void copyTokensFrom(ConnectedAccount other) {
        this.accessToken = other.accessToken;
        this.refreshToken = other.refreshToken;
        this.tokenSecret = other.tokenSecret;
        this.expiresAt = other.expiresAt;
        this.scopes = other.scopes;
        this.apiVersion = other.apiVersion;
    }

    /** True when nothing worth storing is left (an auto-sync switch that is off does not count). */
    public boolean isEmpty() {
        return externalId == null && accessToken == null && refreshToken == null && tokenSecret == null
                && expiresAt == null && scopes == null && connectedAt == null && lastSyncAt == null
                && oldestImportedAt == null && !Boolean.TRUE.equals(autoSync) && apiVersion == null;
    }
}
