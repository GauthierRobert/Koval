package com.koval.trainingplannerbackend.auth;

import java.time.LocalDateTime;
import java.util.function.BiConsumer;
import java.util.function.Consumer;
import java.util.function.Function;

import static com.koval.trainingplannerbackend.auth.IntegrationProvider.COROS;
import static com.koval.trainingplannerbackend.auth.IntegrationProvider.GARMIN;
import static com.koval.trainingplannerbackend.auth.IntegrationProvider.NOLIO;
import static com.koval.trainingplannerbackend.auth.IntegrationProvider.POLAR;
import static com.koval.trainingplannerbackend.auth.IntegrationProvider.STRAVA;
import static com.koval.trainingplannerbackend.auth.IntegrationProvider.SUUNTO;
import static com.koval.trainingplannerbackend.auth.IntegrationProvider.WAHOO;
import static com.koval.trainingplannerbackend.auth.IntegrationProvider.ZWIFT;

/**
 * Provider-named accessors ({@code getStravaAccessToken()}, {@code setGarminUserId(...)}...) over
 * {@link User#getConnectedAccounts()}. They keep provider code readable and unchanged since the
 * tokens moved from ~45 flat {@code User} fields into one {@link ConnectedAccount} per provider.
 *
 * <p>Not persisted: Spring Data maps {@code User} by field and these methods have no backing field.
 * Setting null/false on a provider that is not connected creates nothing; an entry left empty is
 * removed, so a cleared connection leaves no trace in the document. Switches read false, never null.
 */
public interface ProviderAccountAccessors {

    /** This provider's connection, or null when there is none. */
    ConnectedAccount connectedAccount(IntegrationProvider provider);

    /** Applies {@code change} to the provider's connection (created if missing, removed if left empty). */
    void updateConnectedAccount(IntegrationProvider provider, Consumer<ConnectedAccount> change);

    private <T> T read(IntegrationProvider provider, Function<ConnectedAccount, T> getter) {
        ConnectedAccount account = connectedAccount(provider);
        return account == null ? null : getter.apply(account);
    }

    private <T> void write(IntegrationProvider provider, BiConsumer<ConnectedAccount, T> setter, T value) {
        if (connectedAccount(provider) == null && (value == null || Boolean.FALSE.equals(value))) return;
        updateConnectedAccount(provider, account -> setter.accept(account, value));
    }

    // --- STRAVA ---
    default String getStravaId() { return read(STRAVA, ConnectedAccount::getExternalId); }
    default void setStravaId(String value) { write(STRAVA, ConnectedAccount::setExternalId, value); }
    default String getStravaAccessToken() { return read(STRAVA, ConnectedAccount::getAccessToken); }
    default void setStravaAccessToken(String value) { write(STRAVA, ConnectedAccount::setAccessToken, value); }
    default String getStravaRefreshToken() { return read(STRAVA, ConnectedAccount::getRefreshToken); }
    default void setStravaRefreshToken(String value) { write(STRAVA, ConnectedAccount::setRefreshToken, value); }
    default Long getStravaTokenExpiresAt() { return read(STRAVA, ConnectedAccount::getExpiresAt); }
    default void setStravaTokenExpiresAt(Long value) { write(STRAVA, ConnectedAccount::setExpiresAt, value); }
    default LocalDateTime getStravaLastSyncAt() { return read(STRAVA, ConnectedAccount::getLastSyncAt); }
    default void setStravaLastSyncAt(LocalDateTime value) { write(STRAVA, ConnectedAccount::setLastSyncAt, value); }
    default LocalDateTime getStravaLinkedAt() { return read(STRAVA, ConnectedAccount::getConnectedAt); }
    default void setStravaLinkedAt(LocalDateTime value) { write(STRAVA, ConnectedAccount::setConnectedAt, value); }
    default LocalDateTime getStravaOldestImportedAt() { return read(STRAVA, ConnectedAccount::getOldestImportedAt); }
    default void setStravaOldestImportedAt(LocalDateTime value) { write(STRAVA, ConnectedAccount::setOldestImportedAt, value); }

    // --- GARMIN ---
    default String getGarminUserId() { return read(GARMIN, ConnectedAccount::getExternalId); }
    default void setGarminUserId(String value) { write(GARMIN, ConnectedAccount::setExternalId, value); }
    default String getGarminAccessToken() { return read(GARMIN, ConnectedAccount::getAccessToken); }
    default void setGarminAccessToken(String value) { write(GARMIN, ConnectedAccount::setAccessToken, value); }
    default String getGarminAccessTokenSecret() { return read(GARMIN, ConnectedAccount::getTokenSecret); }
    default void setGarminAccessTokenSecret(String value) { write(GARMIN, ConnectedAccount::setTokenSecret, value); }
    default String getGarminRefreshToken() { return read(GARMIN, ConnectedAccount::getRefreshToken); }
    default void setGarminRefreshToken(String value) { write(GARMIN, ConnectedAccount::setRefreshToken, value); }
    /** Whether a Garmin refresh token is stored, without decrypting it. */
    default boolean hasGarminRefreshToken() { return Boolean.TRUE.equals(read(GARMIN, ConnectedAccount::hasRefreshToken)); }
    default Long getGarminTokenExpiresAt() { return read(GARMIN, ConnectedAccount::getExpiresAt); }
    default void setGarminTokenExpiresAt(Long value) { write(GARMIN, ConnectedAccount::setExpiresAt, value); }
    default LocalDateTime getGarminLastSyncAt() { return read(GARMIN, ConnectedAccount::getLastSyncAt); }
    default void setGarminLastSyncAt(LocalDateTime value) { write(GARMIN, ConnectedAccount::setLastSyncAt, value); }
    default Boolean getGarminAutoPushWorkouts() { return Boolean.TRUE.equals(read(GARMIN, ConnectedAccount::getAutoSync)); }
    default void setGarminAutoPushWorkouts(Boolean value) { write(GARMIN, ConnectedAccount::setAutoSync, value); }

    // --- POLAR ---
    default String getPolarUserId() { return read(POLAR, ConnectedAccount::getExternalId); }
    default void setPolarUserId(String value) { write(POLAR, ConnectedAccount::setExternalId, value); }
    default String getPolarAccessToken() { return read(POLAR, ConnectedAccount::getAccessToken); }
    default void setPolarAccessToken(String value) { write(POLAR, ConnectedAccount::setAccessToken, value); }
    default String getPolarRefreshToken() { return read(POLAR, ConnectedAccount::getRefreshToken); }
    default void setPolarRefreshToken(String value) { write(POLAR, ConnectedAccount::setRefreshToken, value); }
    default Long getPolarTokenExpiresAt() { return read(POLAR, ConnectedAccount::getExpiresAt); }
    default void setPolarTokenExpiresAt(Long value) { write(POLAR, ConnectedAccount::setExpiresAt, value); }
    default LocalDateTime getPolarLastSyncAt() { return read(POLAR, ConnectedAccount::getLastSyncAt); }
    default void setPolarLastSyncAt(LocalDateTime value) { write(POLAR, ConnectedAccount::setLastSyncAt, value); }

    // --- SUUNTO ---
    default String getSuuntoUserId() { return read(SUUNTO, ConnectedAccount::getExternalId); }
    default void setSuuntoUserId(String value) { write(SUUNTO, ConnectedAccount::setExternalId, value); }
    default String getSuuntoAccessToken() { return read(SUUNTO, ConnectedAccount::getAccessToken); }
    default void setSuuntoAccessToken(String value) { write(SUUNTO, ConnectedAccount::setAccessToken, value); }
    default String getSuuntoRefreshToken() { return read(SUUNTO, ConnectedAccount::getRefreshToken); }
    default void setSuuntoRefreshToken(String value) { write(SUUNTO, ConnectedAccount::setRefreshToken, value); }
    default Long getSuuntoTokenExpiresAt() { return read(SUUNTO, ConnectedAccount::getExpiresAt); }
    default void setSuuntoTokenExpiresAt(Long value) { write(SUUNTO, ConnectedAccount::setExpiresAt, value); }
    default LocalDateTime getSuuntoLastSyncAt() { return read(SUUNTO, ConnectedAccount::getLastSyncAt); }
    default void setSuuntoLastSyncAt(LocalDateTime value) { write(SUUNTO, ConnectedAccount::setLastSyncAt, value); }
    default Boolean getSuuntoAutoPushWorkouts() { return Boolean.TRUE.equals(read(SUUNTO, ConnectedAccount::getAutoSync)); }
    default void setSuuntoAutoPushWorkouts(Boolean value) { write(SUUNTO, ConnectedAccount::setAutoSync, value); }

    // --- COROS ---
    default String getCorosOpenId() { return read(COROS, ConnectedAccount::getExternalId); }
    default void setCorosOpenId(String value) { write(COROS, ConnectedAccount::setExternalId, value); }
    default String getCorosAccessToken() { return read(COROS, ConnectedAccount::getAccessToken); }
    default void setCorosAccessToken(String value) { write(COROS, ConnectedAccount::setAccessToken, value); }
    default String getCorosRefreshToken() { return read(COROS, ConnectedAccount::getRefreshToken); }
    default void setCorosRefreshToken(String value) { write(COROS, ConnectedAccount::setRefreshToken, value); }
    default Long getCorosTokenExpiresAt() { return read(COROS, ConnectedAccount::getExpiresAt); }
    default void setCorosTokenExpiresAt(Long value) { write(COROS, ConnectedAccount::setExpiresAt, value); }
    default LocalDateTime getCorosLastSyncAt() { return read(COROS, ConnectedAccount::getLastSyncAt); }
    default void setCorosLastSyncAt(LocalDateTime value) { write(COROS, ConnectedAccount::setLastSyncAt, value); }

    // --- WAHOO ---
    default String getWahooUserId() { return read(WAHOO, ConnectedAccount::getExternalId); }
    default void setWahooUserId(String value) { write(WAHOO, ConnectedAccount::setExternalId, value); }
    default String getWahooAccessToken() { return read(WAHOO, ConnectedAccount::getAccessToken); }
    default void setWahooAccessToken(String value) { write(WAHOO, ConnectedAccount::setAccessToken, value); }
    default String getWahooRefreshToken() { return read(WAHOO, ConnectedAccount::getRefreshToken); }
    default void setWahooRefreshToken(String value) { write(WAHOO, ConnectedAccount::setRefreshToken, value); }
    default Long getWahooTokenExpiresAt() { return read(WAHOO, ConnectedAccount::getExpiresAt); }
    default void setWahooTokenExpiresAt(Long value) { write(WAHOO, ConnectedAccount::setExpiresAt, value); }
    default LocalDateTime getWahooLastSyncAt() { return read(WAHOO, ConnectedAccount::getLastSyncAt); }
    default void setWahooLastSyncAt(LocalDateTime value) { write(WAHOO, ConnectedAccount::setLastSyncAt, value); }
    default Boolean getWahooAutoPushWorkouts() { return Boolean.TRUE.equals(read(WAHOO, ConnectedAccount::getAutoSync)); }
    default void setWahooAutoPushWorkouts(Boolean value) { write(WAHOO, ConnectedAccount::setAutoSync, value); }

    // --- ZWIFT ---
    default String getZwiftUserId() { return read(ZWIFT, ConnectedAccount::getExternalId); }
    default void setZwiftUserId(String value) { write(ZWIFT, ConnectedAccount::setExternalId, value); }
    default String getZwiftAccessToken() { return read(ZWIFT, ConnectedAccount::getAccessToken); }
    default void setZwiftAccessToken(String value) { write(ZWIFT, ConnectedAccount::setAccessToken, value); }
    default String getZwiftRefreshToken() { return read(ZWIFT, ConnectedAccount::getRefreshToken); }
    default void setZwiftRefreshToken(String value) { write(ZWIFT, ConnectedAccount::setRefreshToken, value); }
    default LocalDateTime getZwiftLastSyncAt() { return read(ZWIFT, ConnectedAccount::getLastSyncAt); }
    default void setZwiftLastSyncAt(LocalDateTime value) { write(ZWIFT, ConnectedAccount::setLastSyncAt, value); }
    default Boolean getZwiftAutoSyncWorkouts() { return Boolean.TRUE.equals(read(ZWIFT, ConnectedAccount::getAutoSync)); }
    default void setZwiftAutoSyncWorkouts(Boolean value) { write(ZWIFT, ConnectedAccount::setAutoSync, value); }

    // --- NOLIO ---
    default String getNolioUserId() { return read(NOLIO, ConnectedAccount::getExternalId); }
    default void setNolioUserId(String value) { write(NOLIO, ConnectedAccount::setExternalId, value); }
    default String getNolioAccessToken() { return read(NOLIO, ConnectedAccount::getAccessToken); }
    default void setNolioAccessToken(String value) { write(NOLIO, ConnectedAccount::setAccessToken, value); }
    /** Whether a Nolio access token is stored, without decrypting it. */
    default boolean hasNolioAccessToken() { return Boolean.TRUE.equals(read(NOLIO, ConnectedAccount::hasAccessToken)); }
    default String getNolioRefreshToken() { return read(NOLIO, ConnectedAccount::getRefreshToken); }
    default void setNolioRefreshToken(String value) { write(NOLIO, ConnectedAccount::setRefreshToken, value); }
    default Long getNolioTokenExpiresAt() { return read(NOLIO, ConnectedAccount::getExpiresAt); }
    default void setNolioTokenExpiresAt(Long value) { write(NOLIO, ConnectedAccount::setExpiresAt, value); }
    default LocalDateTime getNolioLastSyncAt() { return read(NOLIO, ConnectedAccount::getLastSyncAt); }
    default void setNolioLastSyncAt(LocalDateTime value) { write(NOLIO, ConnectedAccount::setLastSyncAt, value); }
    default Boolean getNolioAutoSyncWorkouts() { return Boolean.TRUE.equals(read(NOLIO, ConnectedAccount::getAutoSync)); }
    default void setNolioAutoSyncWorkouts(Boolean value) { write(NOLIO, ConnectedAccount::setAutoSync, value); }
    default Integer getNolioApiVersion() { return read(NOLIO, ConnectedAccount::getApiVersion); }
    default void setNolioApiVersion(Integer value) { write(NOLIO, ConnectedAccount::setApiVersion, value); }
}
