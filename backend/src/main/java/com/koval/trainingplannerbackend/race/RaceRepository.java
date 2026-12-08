package com.koval.trainingplannerbackend.race;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;

import java.util.List;
import java.util.Optional;

public interface RaceRepository extends MongoRepository<Race, String> {

    /**
     * Projection for list queries: raw GPX blobs (50-500 KB each) are never needed to render a
     * race card. Presence is exposed through {@code hasSwimGpx}/{@code hasBikeGpx}/{@code hasRunGpx}.
     */
    String GPX_EXCLUDED = "{ 'swimGpx': 0, 'bikeGpx': 0, 'runGpx': 0 }";

    @Query(value = "{}", fields = GPX_EXCLUDED)
    Page<Race> findAllWithoutGpx(Pageable pageable);

    /**
     * One race without its GPX blobs: what the {@code races} cache holds. Never save the result
     * (the blobs would be erased); load the full document with {@link #findById} for that.
     */
    @Query(value = "{ '_id': ?0 }", fields = GPX_EXCLUDED)
    Optional<Race> findByIdWithoutGpx(String id);

    List<Race> findByTitleContainingIgnoreCase(String query);

    List<Race> findBySportIgnoreCase(String sport);

    List<Race> findByTitleContainingIgnoreCaseAndSportIgnoreCase(String query, String sport);

    List<Race> findByCountryIgnoreCaseOrRegionIgnoreCase(String country, String region);

    @Query(fields = GPX_EXCLUDED)
    Page<Race> findBySportIgnoreCaseAndCountryIgnoreCaseAndScheduledDateGreaterThanEqual(
            String sport, String country, String fromDate, Pageable pageable);

    @Query(fields = GPX_EXCLUDED)
    Page<Race> findByTitleContainingIgnoreCase(String query, Pageable pageable);

    @Query(fields = GPX_EXCLUDED)
    Page<Race> findBySportIgnoreCase(String sport, Pageable pageable);

    @Query(fields = GPX_EXCLUDED)
    Page<Race> findByTitleContainingIgnoreCaseAndSportIgnoreCase(String query, String sport, Pageable pageable);

    @Query(fields = GPX_EXCLUDED)
    Page<Race> findByCountryIgnoreCaseOrRegionIgnoreCase(String country, String region, Pageable pageable);
}
