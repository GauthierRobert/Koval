package com.koval.trainingplannerbackend.auth;

import org.bson.Document;

import java.util.Collections;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;

/**
 * Where each provider's connection lived on the user document before {@code connectedAccounts}:
 * flat top-level fields such as {@code stravaId} or {@code garminAccessToken}. Read only by the data
 * migration ({@link ConnectedAccountsMigration}).
 *
 * <p>Values are copied in their stored form: encrypted tokens stay encrypted, plaintext legacy
 * tokens stay plaintext (and get encrypted on their next save).
 */
final class LegacyConnectedAccountFields {

    /** Provider -> ({@link ConnectedAccount} field -> legacy top-level field). */
    static final Map<IntegrationProvider, Map<String, String>> FIELDS;

    /** Every legacy top-level field, all providers. */
    static final Set<String> ALL_KEYS;

    /** The legacy provider user id fields ({@code stravaId}...), each had a unique index. */
    static final Set<String> ID_KEYS;

    private static final String AUTO_SYNC = "autoSync";

    static {
        Map<IntegrationProvider, Map<String, String>> fields = new EnumMap<>(IntegrationProvider.class);
        fields.put(IntegrationProvider.STRAVA, tokens("stravaId", "strava", true,
                "lastSyncAt", "stravaLastSyncAt",
                "connectedAt", "stravaLinkedAt",
                "oldestImportedAt", "stravaOldestImportedAt"));
        fields.put(IntegrationProvider.GARMIN, tokens("garminUserId", "garmin", true,
                "lastSyncAt", "garminLastSyncAt",
                "tokenSecret", "garminAccessTokenSecret",
                AUTO_SYNC, "garminAutoPushWorkouts"));
        fields.put(IntegrationProvider.POLAR, tokens("polarUserId", "polar", true,
                "lastSyncAt", "polarLastSyncAt"));
        fields.put(IntegrationProvider.SUUNTO, tokens("suuntoUserId", "suunto", true,
                "lastSyncAt", "suuntoLastSyncAt",
                AUTO_SYNC, "suuntoAutoPushWorkouts"));
        fields.put(IntegrationProvider.COROS, tokens("corosOpenId", "coros", true,
                "lastSyncAt", "corosLastSyncAt"));
        fields.put(IntegrationProvider.ZWIFT, tokens("zwiftUserId", "zwift", false,
                "lastSyncAt", "zwiftLastSyncAt",
                AUTO_SYNC, "zwiftAutoSyncWorkouts"));
        fields.put(IntegrationProvider.NOLIO, tokens("nolioUserId", "nolio", true,
                "lastSyncAt", "nolioLastSyncAt",
                AUTO_SYNC, "nolioAutoSyncWorkouts",
                "apiVersion", "nolioApiVersion"));
        FIELDS = Collections.unmodifiableMap(fields);

        Set<String> all = new LinkedHashSet<>();
        fields.values().forEach(m -> all.addAll(m.values()));
        ALL_KEYS = Collections.unmodifiableSet(all);

        Set<String> ids = new LinkedHashSet<>();
        fields.values().forEach(m -> ids.add(m.get("externalId")));
        ID_KEYS = Collections.unmodifiableSet(ids);
    }

    private LegacyConnectedAccountFields() {
    }

    private static Map<String, String> tokens(String idField, String prefix, boolean hasExpiry, String... extra) {
        Map<String, String> m = new LinkedHashMap<>();
        m.put("externalId", idField);
        m.put("accessToken", prefix + "AccessToken");
        m.put("refreshToken", prefix + "RefreshToken");
        if (hasExpiry) m.put("expiresAt", prefix + "TokenExpiresAt");
        for (int i = 0; i < extra.length; i += 2) m.put(extra[i], extra[i + 1]);
        return Collections.unmodifiableMap(m);
    }

    /** True when {@code user} (raw document) still carries at least one legacy field. */
    static boolean hasAny(Document user) {
        for (String key : ALL_KEYS) {
            if (user.containsKey(key)) return true;
        }
        return false;
    }

    /**
     * The {@code connectedAccounts.<provider>} sub-document built from {@code user}'s legacy fields,
     * or null when they hold nothing worth keeping. A switch that is off is not copied (an absent
     * switch reads as off).
     */
    static Document extract(Document user, IntegrationProvider provider) {
        Document account = new Document();
        // Providers added after the migration (Wahoo) have no legacy flat fields.
        FIELDS.getOrDefault(provider, Map.of()).forEach((target, legacy) -> {
            Object value = user.get(legacy);
            if (value == null) return;
            if (AUTO_SYNC.equals(target) && !Boolean.TRUE.equals(value)) return;
            account.put(target, value);
        });
        return account.isEmpty() ? null : account;
    }
}
