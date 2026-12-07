package com.koval.trainingplannerbackend.race;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.config.startup.StartupTask;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.cache.CacheManager;
import org.springframework.core.io.ClassPathResource;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.text.Normalizer;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.Locale;
import java.util.Objects;
import java.util.regex.Pattern;

/**
 * Imports the curated race catalog bundled in {@code races/catalog.json} (Belgian running,
 * cycling and triathlon events plus the major European races) into the shared {@code races}
 * collection.
 *
 * <p>Idempotent: each entry is upserted by a stable {@code catalogKey} (sport + normalized title),
 * so a new version of the file updates the races it imported instead of duplicating them. A race
 * the community already created under the same title and sport is never overwritten: it only
 * receives the fields it is missing (coordinates, website, date...). The task id is derived from
 * the file's hash, so the import runs again only when the file changes.
 *
 * <p>Every entry was checked against at least two internet sources (listed in its {@code sources}
 * field, not stored). The file carries no coordinates: each race is placed on the map by geocoding
 * its town with {@link RaceGeocoder}; a town that cannot be found leaves the race off the map.
 */
@Component
@ConditionalOnProperty(name = "race.catalog.import-enabled", havingValue = "true", matchIfMissing = true)
public class RaceCatalogImport implements StartupTask {

    private static final Logger log = LoggerFactory.getLogger(RaceCatalogImport.class);
    static final String RESOURCE = "races/catalog.json";
    private static final Pattern NON_ALNUM = Pattern.compile("[^a-z0-9]+");
    private static final Pattern DATE = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");
    private static final long GEOCODE_PAUSE_MS = 150;
    private static final List<String> CACHES = List.of("races", "raceSportFacets", "raceCountryFacets", "raceMapPins");

    private final MongoTemplate mongoTemplate;
    private final ObjectMapper objectMapper;
    private final CacheManager cacheManager;
    private final RaceGeocoder geocoder;
    private final byte[] content;

    public RaceCatalogImport(MongoTemplate mongoTemplate, ObjectMapper objectMapper, CacheManager cacheManager,
                             RaceGeocoder geocoder) {
        this.mongoTemplate = mongoTemplate;
        this.objectMapper = objectMapper;
        this.cacheManager = cacheManager;
        this.geocoder = geocoder;
        this.content = readResource();
    }

    @Override
    public String id() {
        return "race-catalog-" + sha256(content).substring(0, 16);
    }

    @Override
    public boolean run() {
        List<RaceCatalogEntry> entries;
        try {
            entries = objectMapper.readValue(content, new TypeReference<>() {});
        } catch (IOException e) {
            log.warn("Race catalog is not valid JSON: {}", e.getMessage());
            return true; // retrying the same file cannot succeed
        }
        int imported = 0, merged = 0, skipped = 0;
        Set<String> communityKeys = communityRaceKeys();
        Map<List<String>, RaceGeocoder.Coordinates> geocoded = new HashMap<>();
        for (RaceCatalogEntry entry : entries) {
            if (!isValid(entry)) {
                skipped++;
                continue;
            }
            if (mergeIntoCommunityRace(entry, communityKeys, geocoded)) merged++;
            else {
                upsert(entry, geocoded);
                imported++;
            }
        }
        CACHES.forEach(name -> {
            var cache = cacheManager.getCache(name);
            if (cache != null) cache.clear();
        });
        log.info("Race catalog: {} imported, {} merged into existing races, {} skipped", imported, merged, skipped);
        return true;
    }

    static boolean isValid(RaceCatalogEntry e) {
        return e.title() != null && !e.title().isBlank()
                && e.sport() != null && !DistanceCategory.allowedFor(e.sport()).isEmpty()
                && e.scheduledDate() != null && DATE.matcher(e.scheduledDate()).matches()
                && validCoordinate(e.latitude(), 90) && validCoordinate(e.longitude(), 180);
    }

    private static boolean validCoordinate(Double value, double max) {
        return value == null || (value >= -max && value <= max);
    }

    /** {@code TRIATHLON:ironman-70-3-nice}: stable across editions and small wording changes. */
    static String catalogKey(RaceCatalogEntry e) {
        String ascii = Normalizer.normalize(e.title(), Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        String slug = NON_ALNUM.matcher(ascii.toLowerCase(Locale.ROOT)).replaceAll("-").replaceAll("(^-|-$)", "");
        return e.sport().toUpperCase(Locale.ROOT) + ":" + slug;
    }

    /**
     * {@link #matchKey} of every community race (not from this catalog), loaded once so entries
     * with no possible match skip the case-insensitive regex query (a collection scan each).
     */
    private Set<String> communityRaceKeys() {
        Query query = new Query(Criteria.where("catalogKey").is(null));
        query.fields().include("title", "sport");
        Set<String> keys = new HashSet<>();
        for (Race race : mongoTemplate.find(query, Race.class)) {
            if (race.getTitle() == null || race.getSport() == null) continue;
            keys.add(matchKey(withoutFinalNewline(race.getTitle()), withoutFinalNewline(race.getSport())));
        }
        return keys;
    }

    /** The regex's {@code $} also matches before one final newline. */
    private static String withoutFinalNewline(String value) {
        return value.endsWith("\n") ? value.substring(0, value.length() - 1) : value;
    }

    /**
     * Case-folded (title, sport): equal for every pair the case-insensitive anchored regex of
     * {@link #mergeIntoCommunityRace} can match (and possibly a few more). Only a pre-filter: a
     * candidate still goes through that exact query.
     */
    static String matchKey(String title, String sport) {
        return fold(title) + '\u0000' + fold(sport);
    }

    private static String fold(String value) {
        StringBuilder out = new StringBuilder(value.length());
        value.codePoints().forEach(cp -> out.appendCodePoint(Character.toLowerCase(Character.toUpperCase(cp))));
        return out.toString();
    }

    /**
     * A race a user created with the same title and sport (not from this catalog): fill only its
     * missing fields. Returns false when there is none.
     */
    private boolean mergeIntoCommunityRace(RaceCatalogEntry e, Set<String> communityKeys,
                                           Map<List<String>, RaceGeocoder.Coordinates> geocoded) {
        if (!communityKeys.contains(matchKey(e.title().trim(), e.sport()))) return false;
        Query query = new Query(Criteria.where("catalogKey").is(null)
                .and("title").regex("^" + Pattern.quote(e.title().trim()) + "$", "i")
                .and("sport").regex("^" + Pattern.quote(e.sport()) + "$", "i"));
        query.fields().exclude("swimGpx", "bikeGpx", "runGpx");
        Race existing = mongoTemplate.findOne(query, Race.class);
        if (existing == null) return false;
        Update update = new Update();
        if (existing.getLatitude() == null) {
            coordinates(e, geocoded).ifPresent(c -> update.set("latitude", c.latitude()).set("longitude", c.longitude()));
        }
        setIfMissing(update, existing.getWebsite(), "website", e.website());
        setIfMissing(update, existing.getLocation(), "location", e.location());
        setIfMissing(update, existing.getCountry(), "country", e.country());
        setIfMissing(update, existing.getRegion(), "region", e.region());
        setIfMissing(update, existing.getDistance(), "distance", e.distance());
        setIfMissing(update, existing.getDistanceCategory(), "distanceCategory", category(e));
        setIfMissing(update, existing.getDescription(), "description", description(e));
        if (existing.getScheduledDate() == null || existing.getScheduledDate().compareTo(e.scheduledDate()) < 0) {
            // A past edition is replaced by the upcoming one.
            update.set("scheduledDate", e.scheduledDate());
        }
        if (!update.getUpdateObject().isEmpty()) {
            mongoTemplate.updateFirst(new Query(Criteria.where("_id").is(existing.getId())), update, Race.class);
        }
        return true;
    }

    private static void setIfMissing(Update update, Object current, String field, Object value) {
        boolean missing = current == null || (current instanceof String s && s.isBlank());
        if (missing && value != null) update.set(field, value);
    }

    private void upsert(RaceCatalogEntry e, Map<List<String>, RaceGeocoder.Coordinates> geocoded) {
        Update update = new Update()
                .set("title", e.title().trim())
                .set("sport", e.sport().toUpperCase(Locale.ROOT))
                .set("location", e.location())
                .set("country", e.country())
                .set("region", e.region())
                .set("distance", e.distance())
                .set("distanceCategory", category(e))
                .set("swimDistanceM", e.swimDistanceM())
                .set("bikeDistanceM", e.bikeDistanceM())
                .set("runDistanceM", e.runDistanceM())
                .set("elevationGainM", e.elevationGainM())
                .set("description", description(e))
                .set("website", e.website())
                .set("scheduledDate", e.scheduledDate());
        coordinates(e, geocoded).ifPresent(c -> update.set("latitude", c.latitude()).set("longitude", c.longitude()));
        update
                // Editorial flag: only a date confirmed by the organiser counts as verified.
                .set("verified", Boolean.TRUE.equals(e.dateConfirmed()))
                .setOnInsert("createdAt", LocalDateTime.now());
        mongoTemplate.upsert(new Query(Criteria.where("catalogKey").is(catalogKey(e))),
                update.set("catalogKey", catalogKey(e)), Race.class);
    }

    /**
     * The entry's own coordinates, else its town geocoded (paced, to stay polite to the API). A
     * town already found in this run is reused without a call or a pause.
     */
    private java.util.Optional<RaceGeocoder.Coordinates> coordinates(RaceCatalogEntry e,
                                                                    Map<List<String>, RaceGeocoder.Coordinates> geocoded) {
        if (e.latitude() != null && e.longitude() != null) {
            return java.util.Optional.of(new RaceGeocoder.Coordinates(e.latitude(), e.longitude()));
        }
        List<String> town = Arrays.asList(e.location(), e.country());
        RaceGeocoder.Coordinates known = geocoded.get(town);
        if (known != null) return java.util.Optional.of(known);
        java.util.Optional<RaceGeocoder.Coordinates> found = geocoder.geocode(e.location(), e.country());
        found.ifPresent(c -> geocoded.put(town, c));
        try {
            Thread.sleep(GEOCODE_PAUSE_MS);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
        }
        return found;
    }

    private static DistanceCategory category(RaceCatalogEntry e) {
        if (e.distanceCategory() != null) {
            try {
                DistanceCategory c = DistanceCategory.valueOf(e.distanceCategory());
                if (DistanceCategory.allowedFor(e.sport()).contains(c)) return c;
            } catch (IllegalArgumentException ignored) {
                // fall through to inference
            }
        }
        return e.distance() == null ? null : DistanceCategory.infer(e.sport(), e.distance());
    }

    private static String description(RaceCatalogEntry e) {
        String base = Objects.requireNonNullElse(e.description(), "").trim();
        if (Boolean.TRUE.equals(e.dateConfirmed())) return base.isEmpty() ? null : base;
        String note = "Date to be confirmed (projected from the previous edition).";
        return base.isEmpty() ? note : base + " " + note;
    }

    private static byte[] readResource() {
        ClassPathResource resource = new ClassPathResource(RESOURCE);
        if (!resource.exists()) return "[]".getBytes(StandardCharsets.UTF_8);
        try (InputStream in = resource.getInputStream()) {
            return in.readAllBytes();
        } catch (IOException e) {
            log.warn("Could not read {}: {}", RESOURCE, e.getMessage());
            return "[]".getBytes(StandardCharsets.UTF_8);
        }
    }

    private static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
