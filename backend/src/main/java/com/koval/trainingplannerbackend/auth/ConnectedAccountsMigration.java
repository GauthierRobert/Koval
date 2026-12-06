package com.koval.trainingplannerbackend.auth;

import com.koval.trainingplannerbackend.config.startup.StartupTask;
import com.mongodb.MongoBulkWriteException;
import com.mongodb.client.MongoCollection;
import com.mongodb.client.model.BulkWriteOptions;
import com.mongodb.client.model.UpdateOneModel;
import com.mongodb.client.model.WriteModel;
import org.bson.Document;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/**
 * Moves third-party connections from the legacy flat user fields ({@code stravaId},
 * {@code garminAccessToken}, {@code nolioAutoSyncWorkouts}...) into
 * {@code connectedAccounts.<PROVIDER>} and unsets the legacy fields.
 *
 * <ul>
 *   <li>Values are copied as stored: encrypted tokens stay encrypted, plaintext ones stay readable.</li>
 *   <li>Idempotent and safe to re-run: only documents still holding a legacy field are touched, and
 *       an existing {@code connectedAccounts} entry is never overwritten.</li>
 *   <li>Concurrent saves win: each update only applies while the legacy fields still hold the values
 *       read (a full save by the app in between already wrote the new shape and dropped them).</li>
 *   <li>Batched bulk writes. Returns false while documents remain, so the next start retries.</li>
 * </ul>
 * Legacy documents are not read before this has run (no read fallback): a user loaded and saved in
 * between loses those connections and must reconnect. Once no document is left, the legacy unique
 * indexes on the provider id fields ({@code stravaId_1}...) are dropped.
 */
@Component
class ConnectedAccountsMigration implements StartupTask {

    private static final Logger log = LoggerFactory.getLogger(ConnectedAccountsMigration.class);
    static final String COLLECTION = "users";
    static final int BATCH_SIZE = 500;

    private final MongoTemplate mongoTemplate;

    ConnectedAccountsMigration(MongoTemplate mongoTemplate) {
        this.mongoTemplate = mongoTemplate;
    }

    @Override
    public String id() {
        return "connected-accounts-v1";
    }

    @Override
    public boolean run() {
        MongoCollection<Document> users = mongoTemplate.getCollection(COLLECTION);
        Document projection = new Document("connectedAccounts", 1);
        LegacyConnectedAccountFields.ALL_KEYS.forEach(key -> projection.put(key, 1));

        List<WriteModel<Document>> batch = new ArrayList<>(BATCH_SIZE);
        long modified = 0;
        for (Document user : users.find(needsMigration()).projection(projection).batchSize(BATCH_SIZE)) {
            batch.add(updateFor(user));
            if (batch.size() == BATCH_SIZE) {
                modified += flush(users, batch);
            }
        }
        modified += flush(users, batch);

        long remaining = users.countDocuments(needsMigration());
        log.info("ConnectedAccountsMigration: {} user(s) migrated, {} left for the next start", modified, remaining);
        if (remaining > 0) return false;
        dropLegacyIndexes(users);
        return true;
    }

    /** Drops the single-field indexes that covered the legacy provider id fields. */
    static void dropLegacyIndexes(MongoCollection<Document> users) {
        Set<String> idFields = LegacyConnectedAccountFields.ID_KEYS;
        List<String> names = new ArrayList<>();
        for (Document index : users.listIndexes()) {
            Document key = index.get("key", Document.class);
            if (key != null && key.size() == 1 && idFields.contains(key.keySet().iterator().next())) {
                names.add(index.getString("name"));
            }
        }
        names.forEach(name -> {
            users.dropIndex(name);
            log.info("ConnectedAccountsMigration: dropped legacy index {}", name);
        });
    }

    static Document needsMigration() {
        List<Document> any = LegacyConnectedAccountFields.ALL_KEYS.stream()
                .map(key -> new Document(key, new Document("$exists", true)))
                .toList();
        return new Document("$or", any);
    }

    /** The guarded update moving {@code user}'s legacy fields. */
    static UpdateOneModel<Document> updateFor(Document user) {
        Document filter = new Document("_id", user.get("_id"));
        Document set = new Document();
        Document unset = new Document();
        Document existing = user.get("connectedAccounts", Document.class);

        for (String key : LegacyConnectedAccountFields.ALL_KEYS) {
            if (user.containsKey(key)) {
                filter.put(key, user.get(key));
                unset.put(key, "");
            }
        }
        for (IntegrationProvider provider : IntegrationProvider.values()) {
            if (existing != null && existing.containsKey(provider.name())) continue;
            Document account = LegacyConnectedAccountFields.extract(user, provider);
            if (account == null) continue;
            String path = "connectedAccounts." + provider.name();
            filter.put(path, new Document("$exists", false));
            set.put(path, account);
        }

        Document update = new Document("$unset", unset);
        if (!set.isEmpty()) update.put("$set", set);
        return new UpdateOneModel<>(filter, update);
    }

    private static long flush(MongoCollection<Document> users, List<WriteModel<Document>> batch) {
        if (batch.isEmpty()) return 0;
        try {
            return users.bulkWrite(batch, new BulkWriteOptions().ordered(false)).getModifiedCount();
        } catch (MongoBulkWriteException e) {
            // e.g. a provider id already claimed by another account: those users stay on the legacy
            // fields and are retried on the next start.
            e.getWriteErrors().forEach(error -> log.warn("ConnectedAccountsMigration: user update failed: {}",
                    error.getMessage()));
            return e.getWriteResult().getModifiedCount();
        } finally {
            batch.clear();
        }
    }
}
