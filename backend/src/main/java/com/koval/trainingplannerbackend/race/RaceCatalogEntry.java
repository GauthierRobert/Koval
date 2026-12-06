package com.koval.trainingplannerbackend.race;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

/**
 * One race of the bundled catalog ({@code races/catalog.json}), imported by {@link RaceCatalogImport}.
 * {@code dateConfirmed} is false when the date is projected from the previous edition.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record RaceCatalogEntry(
        String title, String sport, String location, String country, String region,
        String distance, String distanceCategory,
        Double swimDistanceM, Double bikeDistanceM, Double runDistanceM, Integer elevationGainM,
        String description, String website, String scheduledDate, Boolean dateConfirmed,
        Double latitude, Double longitude
) {}
