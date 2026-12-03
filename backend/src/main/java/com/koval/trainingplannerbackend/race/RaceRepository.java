package com.koval.trainingplannerbackend.race;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;

import java.util.List;

public interface RaceRepository extends MongoRepository<Race, String> {

    /**
     * Projection for list queries: raw GPX blobs (50-500 KB each) are never needed to render a
     * race card. Presence is exposed through {@code hasSwimGpx}/{@code hasBikeGpx}/{@code hasRunGpx}.
     */
    String GPX_EXCLUDED = "{ 'swimGpx': 0, 'bikeGpx': 0, 'runGpx': 0 }";

    @Query(value = "{}", fields = GPX_EXCLUDED)
    Page<Race> findAllWithoutGpx(Pageable pageable);

    List<Race> findByTitleContainingIgnoreCase(String query);

    List<Race> findBySportIgnoreCase(String sport);

    List<Race> findByTitleContainingIgnoreCaseAndSportIgnoreCase(String query, String sport);

    List<Race> findByCountryIgnoreCaseOrRegionIgnoreCase(String country, String region);

    @Query(fields = GPX_EXCLUDED)
    Page<Race> findBySportIgnoreCaseAndCountryIgnoreCase(String sport, String country, Pageable pageable);

    @Query(fields = GPX_EXCLUDED)
    Page<Race> findByTitleContainingIgnoreCase(String query, Pageable pageable);

    @Query(fields = GPX_EXCLUDED)
    Page<Race> findBySportIgnoreCase(String sport, Pageable pageable);

    @Query(fields = GPX_EXCLUDED)
    Page<Race> findByTitleContainingIgnoreCaseAndSportIgnoreCase(String query, String sport, Pageable pageable);

    @Query(fields = GPX_EXCLUDED)
    Page<Race> findByCountryIgnoreCaseOrRegionIgnoreCase(String country, String region, Pageable pageable);
}
