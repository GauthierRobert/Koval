package com.koval.trainingplannerbackend.config;

import com.mongodb.client.MongoClient;
import org.bson.Document;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * Opens the Mongo connections a cold instance needs before its first request arrives.
 *
 * <p>The driver connects lazily: without this, the first request after a scale-from-zero pays the
 * SRV lookup, TLS handshake and SCRAM authentication against Atlas, and a page firing several calls
 * at once pays it once per call. The driver only fills the pool's minimum on its maintenance cycle.
 * As soon as the {@link MongoClient} bean exists, this pings the server from
 * {@code mongo.pool.min-size} virtual threads at once (see {@code MongoConfig}), in parallel with
 * the rest of the context startup. {@code mongo.warmup.enabled=false} disables it.
 */
@Component
public class MongoConnectionWarmer implements BeanPostProcessor {

    private static final Logger log = LoggerFactory.getLogger(MongoConnectionWarmer.class);
    private static final Document PING = new Document("ping", 1);

    private final int connections;

    public MongoConnectionWarmer(Environment environment) {
        boolean enabled = environment.getProperty("mongo.warmup.enabled", Boolean.class, true);
        int minSize = environment.getProperty("mongo.pool.min-size", Integer.class, 4);
        this.connections = enabled ? Math.max(0, minSize) : 0;
    }

    @Override
    public Object postProcessAfterInitialization(Object bean, String beanName) {
        if (bean instanceof MongoClient client && connections > 0) {
            Thread.ofVirtual().name("mongo-warmup").start(() -> warmUp(client));
        }
        return bean;
    }

    private void warmUp(MongoClient client) {
        long start = System.nanoTime();
        CountDownLatch done = new CountDownLatch(connections);
        for (int i = 0; i < connections; i++) {
            Thread.ofVirtual().name("mongo-warmup-" + i).start(() -> {
                try {
                    client.getDatabase("admin").runCommand(PING);
                } catch (RuntimeException e) {
                    log.debug("Mongo warm-up ping failed: {}", e.getMessage());
                } finally {
                    done.countDown();
                }
            });
        }
        try {
            if (done.await(30, TimeUnit.SECONDS)) {
                log.info("Mongo connections warmed up ({}) in {} ms", connections,
                        (System.nanoTime() - start) / 1_000_000);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
