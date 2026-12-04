package com.koval.trainingplannerbackend.integration.nolio.app;

import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.Optional;

public interface NolioPersonalAppRepository extends MongoRepository<NolioPersonalApp, String> {

    Optional<NolioPersonalApp> findByUserId(String userId);

    boolean existsByUserId(String userId);
}
