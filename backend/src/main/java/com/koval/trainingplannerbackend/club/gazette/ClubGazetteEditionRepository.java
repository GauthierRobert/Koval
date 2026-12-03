package com.koval.trainingplannerbackend.club.gazette;

import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;
import org.springframework.data.mongodb.repository.Update;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface ClubGazetteEditionRepository extends MongoRepository<ClubGazetteEdition, String> {

    List<ClubGazetteEdition> findByClubIdAndStatusOrderByPeriodStartDesc(
            String clubId, GazetteStatus status);

    /** List view: the PDF blob is left in the database. Read-only — never save these back. */
    @Query(fields = "{ 'pdfData': 0 }")
    List<ClubGazetteEdition> findByClubIdOrderByPeriodStartDesc(String clubId, Pageable pageable);

    /** An edition without its PDF blob, for reads that only need metadata. Read-only. */
    @Query(value = "{ '_id': ?0 }", fields = "{ 'pdfData': 0 }")
    Optional<ClubGazetteEdition> findMetadataById(String id);

    /**
     * Records a first view atomically (no rewrite of the edition and its PDF).
     *
     * @return 1 if the user had not read the edition yet, 0 otherwise
     */
    @Query("{ '_id': ?0, 'readBy': { $ne: ?1 } }")
    @Update("{ '$addToSet': { 'readBy': ?1 }, '$inc': { 'viewCount': 1 } }")
    long markRead(String editionId, String userId);

    Optional<ClubGazetteEdition> findByClubIdAndEditionNumber(String clubId, int editionNumber);

    Optional<ClubGazetteEdition> findFirstByClubIdAndStatusAndPeriodStartLessThanEqualAndPeriodEndGreaterThan(
            String clubId, GazetteStatus status, LocalDateTime atStart, LocalDateTime atEnd);

    int countByClubId(String clubId);
}
