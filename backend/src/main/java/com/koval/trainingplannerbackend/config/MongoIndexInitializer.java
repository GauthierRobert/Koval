package com.koval.trainingplannerbackend.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.data.mapping.context.MappingContext;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.index.IndexDefinition;
import org.springframework.data.mongodb.core.index.MongoPersistentEntityIndexResolver;
import org.springframework.data.mongodb.core.index.MongoPersistentEntityIndexResolver.IndexDefinitionHolder;
import org.springframework.data.mongodb.core.mapping.Document;
import org.springframework.data.mongodb.core.mapping.MongoPersistentEntity;
import org.springframework.data.mongodb.core.mapping.MongoPersistentProperty;
import org.springframework.stereotype.Component;

import java.util.HashSet;
import java.util.Set;

/**
 * Creates the indexes declared via {@code @Indexed} / {@code @CompoundIndex} on {@code @Document}
 * classes once the application is ready.
 *
 * <p>{@code spring.data.mongodb.auto-index-creation} stays off on purpose: with it on, a single
 * index that cannot be built (e.g. a unique index over existing duplicate data, or an index whose
 * options changed) aborts startup. Here each index is created independently and failures are only
 * logged, so the app always boots. Index creation is idempotent, so re-running on every start is
 * cheap. Disable with {@code mongo.index-initializer.enabled=false}.
 */
@Component
@ConditionalOnProperty(name = "mongo.index-initializer.enabled", havingValue = "true", matchIfMissing = true)
public class MongoIndexInitializer {

    private static final Logger log = LoggerFactory.getLogger(MongoIndexInitializer.class);

    private final MongoTemplate mongoTemplate;

    public MongoIndexInitializer(MongoTemplate mongoTemplate) {
        this.mongoTemplate = mongoTemplate;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onApplicationReady() {
        ensureIndexes();
    }

    /**
     * Resolves and creates every declared index. Never throws for an individual index failure.
     *
     * @return number of indexes that failed to be created
     */
    public int ensureIndexes() {
        MappingContext<? extends MongoPersistentEntity<?>, MongoPersistentProperty> mappingContext =
                mongoTemplate.getConverter().getMappingContext();
        MongoPersistentEntityIndexResolver resolver = new MongoPersistentEntityIndexResolver(mappingContext);

        Set<String> seen = new HashSet<>();
        int created = 0;
        int failed = 0;
        for (MongoPersistentEntity<?> entity : mappingContext.getPersistentEntities()) {
            if (!entity.isAnnotationPresent(Document.class)) {
                continue;
            }
            for (IndexDefinitionHolder holder : resolveSafely(resolver, entity)) {
                String key = holder.getCollection() + "|" + holder.getIndexKeys().toJson()
                        + "|" + holder.getIndexOptions().toJson();
                if (!seen.add(key)) {
                    continue; // same index declared through an inherited @Document (e.g. Training subtypes)
                }
                if (createIndex(holder)) created++;
                else failed++;
            }
        }
        log.info("Mongo index initialization finished: {} ensured, {} failed", created, failed);
        return failed;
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
