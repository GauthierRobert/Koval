package com.koval.trainingplannerbackend.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.boot.convert.DurationStyle;
import org.springframework.core.env.Environment;
import org.springframework.data.domain.ManagedTypes;
import org.springframework.data.mongodb.MongoManagedTypes;
import org.springframework.data.mongodb.core.mapping.MongoMappingContext;
import org.springframework.stereotype.Component;

import java.time.Duration;

/**
 * Builds the Mongo mapping metadata of every {@code @Document} type in the background.
 *
 * <p>By default the mapping context introspects all managed types (every entity, its properties,
 * annotations and nested types) while the context starts: one of the slowest single steps of a
 * cold start, and tens of MB of allocation that cost garbage collections. Here it starts empty: the
 * types the first requests need are built on first use, as for any type the context does not know
 * yet (the mapping context is thread-safe), and a virtual thread registers the rest
 * {@code app.startup-tasks.delay} later, once the first requests are served. Code that lists the
 * known entities must register the managed types first, as {@link MongoIndexInitializer} does.
 */
@Component
public class MongoMappingContextWarmer implements BeanPostProcessor {

    private static final Logger log = LoggerFactory.getLogger(MongoMappingContextWarmer.class);

    private final ObjectProvider<MongoManagedTypes> managedTypes;
    private final Duration delay;

    public MongoMappingContextWarmer(ObjectProvider<MongoManagedTypes> managedTypes, Environment environment) {
        this.managedTypes = managedTypes;
        this.delay = DurationStyle.detectAndParse(environment.getProperty("app.startup-tasks.delay", "3s"));
    }

    @Override
    public Object postProcessBeforeInitialization(Object bean, String beanName) {
        if (bean instanceof MongoMappingContext context) {
            context.setManagedTypes(ManagedTypes.empty());
        }
        return bean;
    }

    @Override
    public Object postProcessAfterInitialization(Object bean, String beanName) {
        if (bean instanceof MongoMappingContext context) {
            MongoManagedTypes types = managedTypes.getIfAvailable();
            if (types != null) {
                Thread.ofVirtual().name("mongo-mapping-warmup").start(() -> warmUp(context, types));
            }
        }
        return bean;
    }

    private void warmUp(MongoMappingContext context, MongoManagedTypes types) {
        try {
            Thread.sleep(delay);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return;
        }
        long start = System.nanoTime();
        try {
            types.forEach(context::getPersistentEntity);
            log.debug("Mongo mapping metadata built in {} ms", (System.nanoTime() - start) / 1_000_000);
        } catch (RuntimeException e) {
            // A type that fails here fails the same way on first use, where it is reported.
            log.warn("Mongo mapping warm-up stopped: {}", e.getMessage());
        }
    }
}
