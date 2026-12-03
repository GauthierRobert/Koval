package com.koval.trainingplannerbackend.config;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.mongodb.MongoDatabaseFactory;
import org.springframework.data.mongodb.MongoTransactionManager;

/**
 * Makes the services' {@code @Transactional} annotations real Mongo multi-document transactions.
 *
 * <p>Without a {@code TransactionManager} bean Spring Boot does not enable transaction management,
 * so every {@code @Transactional} in the codebase is silently ignored and multi-document writes
 * (club join + chat sync, plan activation, coach assignments) are not atomic.
 *
 * <p>Opt-in ({@code MONGO_TRANSACTIONS_ENABLED=true}) because Mongo transactions need a replica set
 * or sharded cluster: MongoDB Atlas and the Testcontainers {@code MongoDBContainer} qualify, the
 * plain {@code docker-compose} {@code mongo:7} standalone does not (every transactional call would
 * then fail with "Transaction numbers are only allowed on a replica set member").
 */
@Configuration
@ConditionalOnProperty(name = "mongo.transactions.enabled", havingValue = "true")
public class MongoTransactionConfig {

    @Bean
    public MongoTransactionManager transactionManager(MongoDatabaseFactory databaseFactory) {
        return new MongoTransactionManager(databaseFactory);
    }
}
