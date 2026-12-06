package com.koval.trainingplannerbackend.auth;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import org.bson.Document;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.LocalDateTime;
import java.util.Date;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Moving third-party connections from the legacy flat user fields into {@code connectedAccounts}:
 * the {@link ConnectedAccountsMigration} startup task (fields, then legacy indexes) and the lookups
 * by provider id.
 */
class ConnectedAccountsMigrationIntegrationTest extends BaseIntegrationTest {

    /** A token as stored with TOKEN_ENCRYPTION_KEY set: must be copied byte for byte. */
    private static final String SEALED = "enc:v1:c2VhbGVkLXRva2VuLWJ5dGVz";

    @Autowired private ConnectedAccountsMigration migration;
    @Autowired private UserRepository userRepository;

    private Document legacyUser(String id) {
        return new Document("_id", id)
                .append("displayName", "Legacy")
                .append("stravaId", "strava-" + id)
                .append("stravaAccessToken", SEALED)
                .append("stravaRefreshToken", "plain-refresh")
                .append("stravaTokenExpiresAt", 1_900_000_000L)
                .append("stravaLinkedAt", new Date(1_700_000_000_000L))
                .append("garminUserId", "garmin-" + id)
                .append("garminAccessToken", "garmin-at")
                .append("garminAccessTokenSecret", "legacy-secret")
                .append("garminAutoPushWorkouts", true)
                .append("suuntoAutoPushWorkouts", false)
                .append("zwiftAutoSyncWorkouts", false)
                .append("nolioUserId", "usr_" + id)
                .append("nolioAccessToken", "nolio-at")
                .append("nolioApiVersion", 2)
                .append("nolioAutoSyncWorkouts", false);
    }

    private Document raw(String id) {
        return mongoTemplate.getCollection("users").find(new Document("_id", id)).first();
    }

    @Test
    void run_givenLegacyDocument_movesFieldsAndUnsetsThem() {
        mongoTemplate.getCollection("users").insertOne(legacyUser("u1"));

        assertTrue(migration.run());

        Document doc = raw("u1");
        LegacyConnectedAccountFields.ALL_KEYS.forEach(key ->
                assertFalse(doc.containsKey(key), "legacy field " + key + " should be unset"));
        Document accounts = doc.get("connectedAccounts", Document.class);
        Document strava = accounts.get("STRAVA", Document.class);
        assertEquals("strava-u1", strava.getString("externalId"));
        assertEquals(SEALED, strava.getString("accessToken"), "encrypted token copied as stored");
        assertEquals("plain-refresh", strava.getString("refreshToken"));
        assertEquals(1_900_000_000L, strava.getLong("expiresAt"));
        assertEquals(new Date(1_700_000_000_000L), strava.getDate("connectedAt"));

        Document garmin = accounts.get("GARMIN", Document.class);
        assertEquals("legacy-secret", garmin.getString("tokenSecret"));
        assertEquals(Boolean.TRUE, garmin.getBoolean("autoSync"));
        assertEquals(2, accounts.get("NOLIO", Document.class).getInteger("apiVersion"));
        assertFalse(accounts.get("NOLIO", Document.class).containsKey("autoSync"), "a switch that is off is not copied");
        assertFalse(accounts.containsKey("SUUNTO"), "only switched-off fields: nothing to keep");
        assertEquals("Legacy", doc.getString("displayName"), "other fields untouched");
    }

    @Test
    void run_isIdempotent() {
        mongoTemplate.getCollection("users").insertOne(legacyUser("u2"));
        assertTrue(migration.run());
        Document once = raw("u2");

        assertTrue(migration.run());

        assertEquals(once, raw("u2"));
    }

    @Test
    void run_neverOverwritesAnExistingConnectedAccount() {
        Document doc = legacyUser("u3").append("connectedAccounts",
                new Document("STRAVA", new Document("externalId", "strava-new").append("accessToken", "newer")));
        mongoTemplate.getCollection("users").insertOne(doc);

        assertTrue(migration.run());

        Document strava = raw("u3").get("connectedAccounts", Document.class).get("STRAVA", Document.class);
        assertEquals("strava-new", strava.getString("externalId"));
        assertEquals("newer", strava.getString("accessToken"));
        assertFalse(raw("u3").containsKey("stravaId"));
    }

    @Test
    void migratedUser_readsBackThroughTheEntity() {
        mongoTemplate.getCollection("users").insertOne(legacyUser("u4"));
        migration.run();

        User user = userRepository.findById("u4").orElseThrow();

        assertEquals("strava-u4", user.getStravaId());
        assertEquals("plain-refresh", user.getStravaRefreshToken());
        assertEquals(1_900_000_000L, user.getStravaTokenExpiresAt());
        assertTrue(user.getGarminAutoPushWorkouts());
        assertFalse(user.getSuuntoAutoPushWorkouts());
        assertEquals(2, user.getNolioApiVersion());
    }

    @Test
    void run_whenEveryUserIsMigrated_dropsTheLegacyIdIndexes() {
        var users = mongoTemplate.getCollection("users");
        users.createIndex(new Document("stravaId", 1),
                new com.mongodb.client.model.IndexOptions().name("stravaId").unique(true).sparse(true));
        users.createIndex(new Document("nolioUserId", 1),
                new com.mongodb.client.model.IndexOptions().unique(true).sparse(true));
        users.insertOne(legacyUser("u5"));

        assertTrue(migration.run());

        java.util.List<String> names = new java.util.ArrayList<>();
        users.listIndexes().forEach(index -> names.add(index.getString("name")));
        assertFalse(names.contains("stravaId"), "legacy index dropped: " + names);
        assertFalse(names.contains("nolioUserId_1"), "legacy index dropped: " + names);
        assertTrue(names.contains("_id_"));
        assertEquals("u5", userRepository.findByStravaId("strava-u5").orElseThrow().getId());
        assertEquals("u5", userRepository.findByNolioUserId("usr_u5").orElseThrow().getId());
        assertEquals(LocalDateTime.ofInstant(new Date(1_700_000_000_000L).toInstant(), java.time.ZoneOffset.UTC),
                userRepository.findById("u5").orElseThrow().getStravaLinkedAt());
    }

    @Test
    void legacyDocument_beforeMigration_isNotFoundByProviderId() {
        mongoTemplate.getCollection("users").insertOne(legacyUser("u7"));

        assertTrue(userRepository.findByStravaId("strava-u7").isEmpty());
    }

    @Test
    void newUser_isStoredUnderConnectedAccountsOnly_andFoundByProviderId() {
        User user = new User();
        user.setId("u6");
        user.setPolarUserId("polar-6");
        user.setPolarAccessToken("polar-at");
        user.setCorosOpenId("coros-6");
        user.setSuuntoAutoPushWorkouts(false);
        userRepository.save(user);

        Document doc = raw("u6");
        assertFalse(doc.containsKey("polarUserId"), "accessors are not persisted as fields");
        assertFalse(doc.containsKey("suuntoAutoPushWorkouts"));
        Document accounts = doc.get("connectedAccounts", Document.class);
        assertEquals("polar-6", accounts.get("POLAR", Document.class).getString("externalId"));
        assertFalse(accounts.containsKey("SUUNTO"), "switching off a provider that is not connected stores nothing");

        assertEquals("u6", userRepository.findByPolarUserId("polar-6").orElseThrow().getId());
        assertEquals("u6", userRepository.findByCorosOpenId("coros-6").orElseThrow().getId());
        assertTrue(userRepository.findBySuuntoUserId("coros-6").isEmpty());
    }

    @Test
    void clearingEveryField_removesTheEntry() {
        User user = new User();
        user.setZwiftUserId("z");
        user.setZwiftAccessToken("t");
        user.setZwiftUserId(null);
        user.setZwiftAccessToken(null);

        assertNull(user.connectedAccount(IntegrationProvider.ZWIFT));
        assertTrue(user.getConnectedAccounts().isEmpty());
    }
}
