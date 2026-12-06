package com.koval.trainingplannerbackend.wellness;

import org.springframework.data.mongodb.repository.MongoRepository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface WellnessEntryRepository extends MongoRepository<WellnessEntry, String> {

    Optional<WellnessEntry> findByUserIdAndDate(String userId, LocalDate date);

    /** Entries strictly between the two bounds, oldest first (callers pass from-1 / to+1). */
    List<WellnessEntry> findByUserIdAndDateBetweenOrderByDateAsc(String userId, LocalDate after, LocalDate before);

    long deleteByUserIdAndDate(String userId, LocalDate date);
}
