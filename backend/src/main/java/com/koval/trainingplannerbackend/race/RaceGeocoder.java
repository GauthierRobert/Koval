package com.koval.trainingplannerbackend.race;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.Expiry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.util.UriComponentsBuilder;

import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

/**
 * Places a race on the map from its location and country, through the key-less Open-Meteo
 * geocoding API (the same provider as the race-day forecast). Best effort: any failure leaves the
 * race without coordinates, so it simply does not appear on the map.
 */
@Component
public class RaceGeocoder {

    private static final Logger log = LoggerFactory.getLogger(RaceGeocoder.class);
    private static final String ENDPOINT = "https://geocoding-api.open-meteo.com/v1/search";

    /** How long a found place is remembered; places do not move. */
    private static final Duration FOUND_TTL = Duration.ofHours(24);
    /** How long a place with no match is remembered (short: the catalog text may be fixed). */
    private static final Duration NOT_FOUND_TTL = Duration.ofMinutes(10);

    private final RestTemplate restTemplate;
    private final boolean enabled;
    /**
     * Answers by (place as queried, country as compared): the same towns come back on every race
     * save and catalog import. Request failures are not remembered.
     */
    private final Cache<LookupKey, Optional<Coordinates>> memo = Caffeine.newBuilder()
            .maximumSize(2_000)
            .expireAfter(Expiry.creating((LookupKey key, Optional<Coordinates> value) ->
                    value.isPresent() ? FOUND_TTL : NOT_FOUND_TTL))
            .build();

    private record LookupKey(String place, String country) {}

    public RaceGeocoder(@Value("${race.geocoding.enabled:true}") boolean enabled) {
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout((int) Duration.ofSeconds(3).toMillis());
        factory.setReadTimeout((int) Duration.ofSeconds(4).toMillis());
        this.restTemplate = new RestTemplate(factory);
        this.enabled = enabled;
    }

    public record Coordinates(double latitude, double longitude) {}

    /**
     * Sets the race's coordinates from its location when it has none. Returns whether the race
     * now has coordinates.
     */
    public boolean fillCoordinates(Race race) {
        if (race.getLatitude() != null && race.getLongitude() != null) return true;
        Optional<Coordinates> found = geocode(race.getLocation(), race.getCountry());
        found.ifPresent(c -> {
            race.setLatitude(c.latitude());
            race.setLongitude(c.longitude());
        });
        return found.isPresent();
    }

    /** First populated place named {@code location}, in {@code country} when one is given. */
    public Optional<Coordinates> geocode(String location, String country) {
        if (!enabled || location == null || location.isBlank()) return Optional.empty();
        // "Hoorn, Noord-Holland" / "Coo (Stavelot)" → "Hoorn" / "Coo": the API matches place
        // names, not addresses.
        String place = location.split("[,(/]")[0].trim();
        if (place.isEmpty()) return Optional.empty();
        // The country only filters the results, compared trimmed and lower-cased (blank = none).
        String countryKey = country == null || country.isBlank() ? "" : country.trim().toLowerCase(Locale.ROOT);
        LookupKey key = new LookupKey(place, countryKey);
        Optional<Coordinates> known = memo.getIfPresent(key);
        if (known != null) return known;
        Optional<Coordinates> answer = lookup(place, country);
        if (answer != null) memo.put(key, answer);
        return answer == null ? Optional.empty() : answer;
    }

    /** The API's answer, or {@code null} when the request failed (not remembered). */
    private Optional<Coordinates> lookup(String place, String country) {
        String url = UriComponentsBuilder.fromUriString(ENDPOINT)
                .queryParam("name", place)
                .queryParam("count", 10)
                .queryParam("language", "en")
                .queryParam("format", "json")
                .encode()
                .toUriString();
        try {
            SearchResponse response = restTemplate.getForObject(url, SearchResponse.class);
            if (response == null || response.results == null) return Optional.empty();
            return response.results.stream()
                    .filter(r -> r.latitude != null && r.longitude != null)
                    .filter(r -> country == null || country.isBlank() || sameCountry(country, r))
                    .findFirst()
                    .map(r -> new Coordinates(r.latitude, r.longitude));
        } catch (RestClientException e) {
            log.debug("Geocoding failed for '{}' ({}): {}", place, country, e.getMessage());
            return null;
        }
    }

    /** Country names the geocoder spells differently from the catalog. */
    private static final java.util.Map<String, String> COUNTRY_ALIASES = java.util.Map.of(
            "czech republic", "czechia",
            "turkey", "türkiye",
            "the netherlands", "netherlands");

    private static boolean sameCountry(String country, Result r) {
        String raw = country.trim().toLowerCase(Locale.ROOT);
        String wanted = COUNTRY_ALIASES.getOrDefault(raw, raw);
        return (r.country != null && r.country.toLowerCase(Locale.ROOT).equals(wanted))
                || (r.country_code != null && r.country_code.toLowerCase(Locale.ROOT).equals(wanted));
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    static final class SearchResponse {
        public List<Result> results;
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    static final class Result {
        public Double latitude;
        public Double longitude;
        public String country;
        public String country_code;
    }
}
