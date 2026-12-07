package com.koval.trainingplannerbackend.club.recurring;

import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;

import java.time.LocalDate;
import java.util.List;

public interface RecurringSessionTemplateRepository extends MongoRepository<RecurringSessionTemplate, String> {
    List<RecurringSessionTemplate> findByClubId(String clubId);
    List<RecurringSessionTemplate> findByClubIdAndActiveTrue(String clubId);
    List<RecurringSessionTemplate> findByActiveTrue();

    /**
     * Read-only listing of a club's templates without the raw GPX bytes ({@code gpxData} is
     * {@code @JsonIgnore}d; materializing an occurrence reloads the template by id). Never save
     * the returned documents: the excluded field would be erased.
     */
    @Query(value = "{ 'clubId': ?0 }", fields = "{ 'gpxData': 0 }")
    List<RecurringSessionTemplate> findByClubIdWithoutGpxData(String clubId);

    /** Read-only (virtual occurrences): {@code gpxData} is excluded, never save the results. */
    @Query(value = "{ 'clubId': ?0, 'active': true, $or: [ { 'endDate': null }, { 'endDate': { $gte: ?1 } } ] }",
            fields = "{ 'gpxData': 0 }")
    List<RecurringSessionTemplate> findActiveAndNotExpiredForClub(String clubId, LocalDate today);

    /** Read-only (virtual occurrences): {@code gpxData} is excluded, never save the results. */
    @Query(value = "{ 'clubId': { $in: ?0 }, 'active': true, $or: [ { 'endDate': null }, { 'endDate': { $gte: ?1 } } ] }",
            fields = "{ 'gpxData': 0 }")
    List<RecurringSessionTemplate> findActiveAndNotExpiredForClubs(List<String> clubIds, LocalDate today);
}
