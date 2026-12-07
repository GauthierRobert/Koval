package com.koval.trainingplannerbackend.config;

import com.koval.trainingplannerbackend.config.startup.StartupTask;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.mapping.context.MappingContext;
import org.springframework.data.mongodb.MongoManagedTypes;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.index.IndexDefinition;
import org.springframework.data.mongodb.core.index.MongoPersistentEntityIndexResolver;
import org.springframework.data.mongodb.core.index.MongoPersistentEntityIndexResolver.IndexDefinitionHolder;
import org.springframework.data.mongodb.core.mapping.Document;
import org.springframework.data.mongodb.core.mapping.MongoPersistentEntity;
import org.springframework.data.mongodb.core.mapping.MongoPersistentProperty;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Creates the indexes declared via {@code @Indexed} / {@code @CompoundIndex} on {@code @Document}
 * classes, as a background {@link StartupTask}.
 *
 * <p>{@code spring.data.mongodb.auto-index-creation} stays off on purpose: with it on, a single
 * index that cannot be built (e.g. a unique index over existing duplicate data, or an index whose
 * options changed) aborts startup. Here each index is created independently and failures are only
 * logged, so the app always boots.
 *
 * <p>The task id is a fingerprint of the declared index set: one {@code createIndex} round trip per
 * index (100+) only happens when an index is added or changed, not on every cold start. A run with
 * failures is retried on the next start. To force a run, delete the {@code mongo-indexes:*}
 * document from {@code startup_tasks}. Disable with {@code mongo.index-initializer.enabled=false}.
 */
@Component
@ConditionalOnProperty(name = "mongo.index-initializer.enabled", havingValue = "true", matchIfMissing = true)
public class MongoIndexInitializer implements StartupTask {

    private static final Logger log = LoggerFactory.getLogger(MongoIndexInitializer.class);

    private final MongoTemplate mongoTemplate;
    private final MongoManagedTypes managedTypes;

    public MongoIndexInitializer(MongoTemplate mongoTemplate, MongoManagedTypes managedTypes) {
        this.mongoTemplate = mongoTemplate;
        this.managedTypes = managedTypes;
    }

    /** Memoized {@link #id()}: the declared index set is fixed for the life of the process. */
    private volatile String id;

    @Override
    public String id() {
        String result = id;
        if (result == null) {
            // Deterministic, so a concurrent first call computing it twice is harmless.
            result = "mongo-indexes:" + fingerprint(resolveDeclaredIndexes().keySet());
            id = result;
        }
        return result;
    }

    @Override
    public boolean run() {
        return ensureIndexes() == 0;
    }

    /**
     * Resolves and creates every declared index. Never throws for an individual index failure.
     *
     * @return number of indexes that failed to be created
     */
    public int ensureIndexes() {
        int created = 0;
        int failed = 0;
        for (IndexDefinitionHolder holder : resolveDeclaredIndexes().values()) {
            if (createIndex(holder)) created++;
            else failed++;
        }
        log.info("Mongo index initialization finished: {} ensured, {} failed", created, failed);
        return failed;
    }

    /** Declared indexes keyed by collection, keys and options; inherited duplicates appear once. */
    private Map<String, IndexDefinitionHolder> resolveDeclaredIndexes() {
        MappingContext<? extends MongoPersistentEntity<?>, MongoPersistentProperty> mappingContext =
                mongoTemplate.getConverter().getMappingContext();
        MongoPersistentEntityIndexResolver resolver = new MongoPersistentEntityIndexResolver(mappingContext);
        // The mapping context learns its entities in the background (MongoMappingContextWarmer):
        // register every @Document type before listing them.
        managedTypes.forEach(mappingContext::getPersistentEntity);

        Map<String, IndexDefinitionHolder> indexes = new LinkedHashMap<>();
        for (MongoPersistentEntity<?> entity : mappingContext.getPersistentEntities()) {
            if (!entity.isAnnotationPresent(Document.class)) {
                continue;
            }
            for (IndexDefinitionHolder holder : resolveSafely(resolver, entity)) {
                String key = holder.getCollection() + "|" + holder.getIndexKeys().toJson()
                        + "|" + holder.getIndexOptions().toJson();
                // Same index declared through an inherited @Document (e.g. Training subtypes) is kept once.
                indexes.putIfAbsent(key, holder);
            }
        }
        return indexes;
    }

    static String fingerprint(Set<String> indexKeys) {
        List<String> sorted = new ArrayList<>(indexKeys);
        sorted.sort(null);
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            for (String key : sorted) {
                digest.update(key.getBytes(StandardCharsets.UTF_8));
                digest.update((byte) '\n');
            }
            return HexFormat.of().formatHex(digest.digest()).substring(0, 16);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private Iterable<IndexDefinitionHolder> resolveSafely(MongoPersistentEntityIndexResolver resolver,
                                                          MongoPersistentEntity<?> entity) {
        try {
            return resolver.resolveIndexForEntity(entity);
        } catch (RuntimeException e) {
            log.warn("Could not resolve indexes for {} (collection {}): {}",
                    entity.getName(), entity.getCollection(), e.getMessage());
            return Set.of();
        }
    }

    private boolean createIndex(IndexDefinitionHolder holder) {
        IndexDefinition definition = holder.getIndexDefinition();
        try {
            mongoTemplate.indexOps(holder.getCollection()).createIndex(definition);
            return true;
        } catch (RuntimeException e) {
            log.warn("Failed to create Mongo index '{}' on collection '{}' (keys {}): {}",
                    indexName(holder), holder.getCollection(), holder.getIndexKeys().toJson(), e.getMessage());
            return false;
        }
    }

    private static String indexName(IndexDefinitionHolder holder) {
        Object name = holder.getIndexOptions().get("name");
        return name != null ? name.toString() : holder.getIndexKeys().toJson();
    }
}
