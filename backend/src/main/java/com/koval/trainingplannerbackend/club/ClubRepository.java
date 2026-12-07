package com.koval.trainingplannerbackend.club;

import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;
import org.springframework.data.mongodb.repository.Update;

import java.util.List;

public interface ClubRepository extends MongoRepository<Club, String> {
    List<Club> findByVisibility(ClubVisibility visibility);
    List<Club> findByVisibility(ClubVisibility visibility, Pageable pageable);

    /** Atomic {@code memberCount + 1} (no read-modify-save of the club); returns 0 when the club does not exist. */
    @Query("{ '_id': ?0 }")
    @Update("{ '$inc': { 'memberCount': 1 } }")
    long incrementMemberCount(String clubId);

    /**
     * Atomic {@code memberCount - 1}, never below 0 (no write when it is already 0); returns 0 when
     * nothing was decremented (count already 0, or no such club).
     */
    @Query("{ '_id': ?0, 'memberCount': { $gt: 0 } }")
    @Update("{ '$inc': { 'memberCount': -1 } }")
    long decrementMemberCount(String clubId);
}
