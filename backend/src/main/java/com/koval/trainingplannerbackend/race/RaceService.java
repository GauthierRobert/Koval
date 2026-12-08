package com.koval.trainingplannerbackend.race;

import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.pacing.dto.RouteCoordinate;
import com.koval.trainingplannerbackend.pacing.gpx.GpxParseResult;
import com.koval.trainingplannerbackend.pacing.gpx.GpxParser;
import org.bson.Document;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.cache.annotation.Caching;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.aggregation.Aggregation;
import org.springframework.data.mongodb.core.aggregation.AggregationResults;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;
import org.springframework.util.Assert;

import java.io.ByteArrayInputStream;
import java.time.LocalDateTime;
import java.util.List;
import java.util.NoSuchElementException;


@Service
public class RaceService {

    /** Default page size applied to the unpaginated overload (AI/MCP tool callers). */
    private static final int DEFAULT_SEARCH_PAGE_SIZE = 50;
    /** Hard cap on per-page results regardless of caller-supplied size. */
    private static final int MAX_SEARCH_PAGE_SIZE = 200;

    private final RaceRepository repository;
    private final GpxParser gpxParser;
    private final MongoTemplate mongoTemplate;
    private final RaceGeocoder geocoder;

    public RaceService(RaceRepository repository, GpxParser gpxParser, MongoTemplate mongoTemplate,
                       RaceGeocoder geocoder) {
        this.repository = repository;
        this.gpxParser = gpxParser;
        this.mongoTemplate = mongoTemplate;
        this.geocoder = geocoder;
    }

    public List<Race> searchRaces(String query, String sport, String region) {
        return searchRaces(query, sport, region, PageRequest.of(0, DEFAULT_SEARCH_PAGE_SIZE)).getContent();
    }

    public Page<Race> searchRaces(String query, String sport, String region, Pageable pageable) {
        Pageable bounded = capPageSize(pageable);
        if (query != null && !query.isBlank() && sport != null && !sport.isBlank()) {
            return repository.findByTitleContainingIgnoreCaseAndSportIgnoreCase(query.trim(), sport.trim(), bounded);
        }
        if (query != null && !query.isBlank()) {
            return repository.findByTitleContainingIgnoreCase(query.trim(), bounded);
        }
        if (sport != null && !sport.isBlank()) {
            return repository.findBySportIgnoreCase(sport.trim(), bounded);
        }
        if (region != null && !region.isBlank()) {
            return repository.findByCountryIgnoreCaseOrRegionIgnoreCase(region.trim(), region.trim(), bounded);
        }
        return repository.findAllWithoutGpx(bounded);
    }

    private Pageable capPageSize(Pageable pageable) {
        if (pageable.getPageSize() <= MAX_SEARCH_PAGE_SIZE) return pageable;
        return PageRequest.of(pageable.getPageNumber(), MAX_SEARCH_PAGE_SIZE, pageable.getSort());
    }

    /**
     * The race without its GPX blobs (cached: the blobs are 50-500 KB each). GPX presence is read
     * from the {@code has*Gpx} flags ({@link Race#bikeGpxPresent()} etc.); the bytes come from
     * {@link #getGpxBytes}. Never save the returned instance: it would erase the GPX files.
     */
    @Cacheable(value = "races", key = "#id")
    public Race getRaceById(String id) {
        Assert.notNull(id, "The given id must not be null");
        return repository.findByIdWithoutGpx(id)
                .orElseThrow(() -> new NoSuchElementException("Race not found"));
    }

    /** The full race document, GPX blobs included, for read-modify-save. Not cached. */
    private Race loadFullRace(String id) {
        return repository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Race not found"));
    }

    /** Only the requested fields of a race (plus its id), or "Race not found". */
    private Race loadRaceFields(String id, String... fields) {
        Query query = new Query(Criteria.where("_id").is(id));
        query.fields().include(fields);
        Race race = mongoTemplate.findOne(query, Race.class);
        if (race == null) {
            throw new NoSuchElementException("Race not found");
        }
        return race;
    }

    @Caching(evict = {
            @CacheEvict(value = "raceSportFacets", allEntries = true),
            @CacheEvict(value = "raceCountryFacets", allEntries = true),
            @CacheEvict(value = "raceMapPins", allEntries = true)
    })
    public Race createRace(String userId, Race race) {
        // Never honour a client-supplied id on create: save() would overwrite that document.
        race.setId(null);
        race.setCreatedBy(userId);
        race.setCreatedAt(LocalDateTime.now());
        // Server-owned: verification is an editorial flag, and GPX files go through uploadGpx
        // (parsed and validated there), never inline in the create body.
        race.setVerified(null);
        race.setSwimGpx(null);
        race.setBikeGpx(null);
        race.setRunGpx(null);
        race.setHasSwimGpx(null);
        race.setHasBikeGpx(null);
        race.setHasRunGpx(null);
        race.setCatalogKey(null);
        backfillDistanceCategory(race);
        placeOnMap(race);
        return repository.save(race);
    }

    /**
     * If a sport+distance pair came in without an explicit DistanceCategory, try
     * to infer one from the display string. Keeps legacy callers and
     * loosely-formatted AI output filterable without a separate migration step.
     */
    private void backfillDistanceCategory(Race race) {
        if (race.getDistanceCategory() == null && race.getSport() != null && race.getDistance() != null) {
            DistanceCategory inferred = DistanceCategory.infer(race.getSport(), race.getDistance());
            if (inferred != null) race.setDistanceCategory(inferred);
        }
    }

    @Caching(evict = {
            @CacheEvict(value = "races", key = "#raceId"),
            @CacheEvict(value = "raceSportFacets", allEntries = true),
            @CacheEvict(value = "raceCountryFacets", allEntries = true),
            @CacheEvict(value = "raceMapPins", allEntries = true)
    })
    public Race updateRace(String raceId, Race updates) {
        validateLoops(updates.getSwimGpxLoops());
        validateLoops(updates.getBikeGpxLoops());
        validateLoops(updates.getRunGpxLoops());
        // Full document: it is saved back whole, so the GPX blobs must be loaded with it.
        Race existing = loadFullRace(raceId);
        boolean moved = changed(updates.getLocation(), existing.getLocation())
                || changed(updates.getCountry(), existing.getCountry());
        if (moved && updates.getLatitude() == null) {
            // New place without explicit coordinates: geocode it again below.
            existing.setLatitude(null);
            existing.setLongitude(null);
        }
        mergeIfPresent(updates.getTitle(), existing::setTitle);
        mergeIfPresent(updates.getSport(), existing::setSport);
        mergeIfPresent(updates.getLocation(), existing::setLocation);
        mergeIfPresent(updates.getCountry(), existing::setCountry);
        mergeIfPresent(updates.getRegion(), existing::setRegion);
        mergeIfPresent(updates.getDistance(), existing::setDistance);
        mergeIfPresent(updates.getDistanceCategory(), existing::setDistanceCategory);
        mergeIfPresent(updates.getSwimDistanceM(), existing::setSwimDistanceM);
        mergeIfPresent(updates.getBikeDistanceM(), existing::setBikeDistanceM);
        mergeIfPresent(updates.getRunDistanceM(), existing::setRunDistanceM);
        mergeIfPresent(updates.getElevationGainM(), existing::setElevationGainM);
        mergeIfPresent(updates.getDescription(), existing::setDescription);
        mergeIfPresent(updates.getWebsite(), existing::setWebsite);
        mergeIfPresent(updates.getScheduledDate(), existing::setScheduledDate);
        mergeIfPresent(updates.getSwimGpxLoops(), existing::setSwimGpxLoops);
        mergeIfPresent(updates.getBikeGpxLoops(), existing::setBikeGpxLoops);
        mergeIfPresent(updates.getRunGpxLoops(), existing::setRunGpxLoops);
        if (updates.getLatitude() != null && updates.getLongitude() != null) {
            existing.setLatitude(updates.getLatitude());
            existing.setLongitude(updates.getLongitude());
        }
        backfillDistanceCategory(existing);
        placeOnMap(existing);
        return repository.save(existing);
    }

    private static boolean changed(String update, String current) {
        return update != null && !update.equalsIgnoreCase(current == null ? "" : current);
    }

    /**
     * Keeps client-supplied coordinates only when they are a real position, then geocodes the
     * location when there are none. Best effort: a race without coordinates is simply not mapped.
     */
    private void placeOnMap(Race race) {
        Double lat = race.getLatitude();
        Double lng = race.getLongitude();
        if (lat == null || lng == null || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
            race.setLatitude(null);
            race.setLongitude(null);
        }
        geocoder.fillCoordinates(race);
    }

    /**
     * Every upcoming race that has a position, as light map pins. One cached list for the whole
     * catalog (a few hundred small records): the page filters it by sport, date and distance
     * client-side, so switching sport or filter needs no request.
     */
    @Cacheable("raceMapPins")
    public List<RaceMapPin> getMapPins() {
        Query query = new Query(Criteria.where("latitude").ne(null)
                .and("longitude").ne(null)
                .and("scheduledDate").gte(java.time.LocalDate.now().toString()))
                .with(Sort.by(Sort.Direction.ASC, "scheduledDate"));
        query.fields().include("title", "sport", "location", "country", "scheduledDate",
                "distanceCategory", "verified", "latitude", "longitude");
        return mongoTemplate.find(query, Race.class).stream().map(RaceMapPin::from).toList();
    }

    private <T> void mergeIfPresent(T value, java.util.function.Consumer<T> setter) {
        if (value != null) setter.accept(value);
    }

    private void validateLoops(Integer loops) {
        if (loops != null && loops < 1) {
            throw new IllegalArgumentException("Loop count must be at least 1");
        }
    }

    /**
     * Stores the GPX for one discipline. Races are a shared catalog, so only the race creator may
     * upload, replace or delete GPX files. Legacy/catalog races without a creator accept a first
     * upload for an empty discipline from any user (the conditional update makes that a
     * first-writer-wins operation), but an existing GPX can then never be replaced by others.
     */
    @Caching(evict = {
        @CacheEvict(value = "races", key = "#raceId"),
        @CacheEvict(value = "raceRoutes", key = "#raceId + '_' + #discipline.toLowerCase()"),
        @CacheEvict(value = "raceGpxParsed", key = "#raceId + '_' + #discipline.toLowerCase()"),
        @CacheEvict(value = "raceSportFacets", allEntries = true),
        @CacheEvict(value = "raceCountryFacets", allEntries = true)
    })
    public void uploadGpx(String userId, String raceId, String discipline, byte[] gpxBytes) {
        String field = gpxField(discipline);
        Race race = loadRaceFields(raceId, "createdBy");
        Criteria criteria = Criteria.where("_id").is(raceId);
        if (!isCreator(userId, race)) {
            if (race.getCreatedBy() != null) {
                throw gpxForbidden();
            }
            criteria = criteria.and("createdBy").is(null).and(field).is(null);
        }
        long matched = mongoTemplate.updateFirst(new Query(criteria), Update.update(field, gpxBytes).set(gpxFlagField(field), true), Race.class)
                .getMatchedCount();
        if (matched == 0) {
            throw new ForbiddenOperationException(
                    "A GPX already exists for this discipline; only the race creator can replace it",
                    "RACE_GPX_FORBIDDEN");
        }
    }

    @Caching(evict = {
        @CacheEvict(value = "races", key = "#raceId"),
        @CacheEvict(value = "raceRoutes", key = "#raceId + '_' + #discipline.toLowerCase()"),
        @CacheEvict(value = "raceGpxParsed", key = "#raceId + '_' + #discipline.toLowerCase()")
    })
    public void deleteGpx(String userId, String raceId, String discipline) {
        String field = gpxField(discipline);
        Race race = loadRaceFields(raceId, "createdBy");
        if (!isCreator(userId, race)) {
            throw gpxForbidden();
        }
        mongoTemplate.updateFirst(new Query(Criteria.where("_id").is(raceId)), new Update().unset(field).unset(gpxFlagField(field)), Race.class);
    }

    private static boolean isCreator(String userId, Race race) {
        return userId != null && userId.equals(race.getCreatedBy());
    }

    private static ForbiddenOperationException gpxForbidden() {
        return new ForbiddenOperationException("Only the race creator can modify its GPX files", "RACE_GPX_FORBIDDEN");
    }

    /** {@code swimGpx} → {@code hasSwimGpx}: the presence flag stored next to each GPX blob. */
    static String gpxFlagField(String gpxField) {
        return "has" + Character.toUpperCase(gpxField.charAt(0)) + gpxField.substring(1);
    }

    private static String gpxField(String discipline) {
        return switch (discipline.toLowerCase()) {
            case "swim" -> "swimGpx";
            case "bike" -> "bikeGpx";
            case "run" -> "runGpx";
            default -> throw new IllegalArgumentException("Discipline must be swim, bike, or run");
        };
    }

    public byte[] getGpxBytes(String raceId, String discipline) {
        // Load only the requested blob. An unknown discipline still reports "Race not found" first
        // for a missing race, then fails in the switch below, as before.
        String field = discipline == null ? null : switch (discipline.toLowerCase()) {
            case "swim" -> "swimGpx";
            case "bike" -> "bikeGpx";
            case "run" -> "runGpx";
            default -> null;
        };
        Race race = loadRaceFields(raceId, field != null ? field : "_id");
        byte[] gpx = switch (discipline.toLowerCase()) {
            case "swim" -> race.getSwimGpx();
            case "bike" -> race.getBikeGpx();
            case "run" -> race.getRunGpx();
            default -> throw new IllegalArgumentException("Discipline must be swim, bike, or run");
        };
        if (gpx == null) {
            throw new NoSuchElementException("No GPX file for discipline: " + discipline);
        }
        return gpx;
    }

    @Cacheable(value = "raceRoutes", key = "#raceId + '_' + #discipline.toLowerCase()")
    public List<RouteCoordinate> getRouteCoordinates(String raceId, String discipline) {
        byte[] gpxBytes = getGpxBytes(raceId, discipline);
        GpxParseResult result = gpxParser.parseWithCoordinates(new ByteArrayInputStream(gpxBytes));
        return result.routeCoordinates();
    }

    /**
     * The parsed course of one discipline. Cached (a few entries: segments of a long course are
     * large) because pacing and briefing parse the same course repeatedly. The result is an
     * immutable record; callers derive new results from it and never modify its lists.
     */
    @Cacheable(value = "raceGpxParsed", key = "#raceId + '_' + #discipline.toLowerCase()")
    public GpxParseResult parseGpx(String raceId, String discipline) {
        byte[] gpxBytes = getGpxBytes(raceId, discipline);
        return gpxParser.parseWithCoordinates(new ByteArrayInputStream(gpxBytes));
    }

    /**
     * Sports present in the catalog. Races without a sport yet (e.g. created by title while AI
     * completion failed) are left out: they cannot be browsed by sport, and a null facet breaks
     * the catalog UI.
     */
    @Cacheable("raceSportFacets")
    public List<RaceController.SportFacet> getSportFacets() {
        Aggregation agg = Aggregation.newAggregation(
                Aggregation.match(Criteria.where("sport").nin(null, "")),
                Aggregation.group("sport")
                        .count().as("raceCount")
                        .addToSet("country").as("countries"),
                Aggregation.project("raceCount")
                        .and("_id").as("sport")
                        .and("countries").size().as("countryCount"),
                Aggregation.sort(org.springframework.data.domain.Sort.Direction.DESC, "raceCount")
        );
        AggregationResults<Document> results = mongoTemplate.aggregate(agg, "races", Document.class);
        return results.getMappedResults().stream()
                .map(doc -> new RaceController.SportFacet(
                        doc.getString("sport"),
                        doc.getInteger("raceCount", 0),
                        doc.getInteger("countryCount", 0)
                ))
                .toList();
    }

    @Cacheable(value = "raceCountryFacets", key = "#sport")
    public List<RaceController.CountryFacet> getCountryFacets(String sport) {
        Aggregation agg = Aggregation.newAggregation(
                Aggregation.match(Criteria.where("sport").regex("^" + java.util.regex.Pattern.quote(sport) + "$", "i")
                        .and("country").nin(null, "")),
                Aggregation.group("country")
                        .count().as("raceCount"),
                Aggregation.project("raceCount")
                        .and("_id").as("country"),
                Aggregation.sort(org.springframework.data.domain.Sort.Direction.DESC, "raceCount")
        );
        AggregationResults<Document> results = mongoTemplate.aggregate(agg, "races", Document.class);
        return results.getMappedResults().stream()
                .map(doc -> new RaceController.CountryFacet(
                        doc.getString("country"),
                        doc.getInteger("raceCount", 0)
                ))
                .toList();
    }

    /**
     * Upcoming races of a sport in a country, the next one first. Past and undated races are left
     * out: the catalog list never shows them, so paging over them would hide upcoming ones.
     */
    public Page<Race> browse(String sport, String country, Pageable pageable) {
        Pageable sorted = PageRequest.of(
                pageable.getPageNumber(),
                Math.min(Math.max(pageable.getPageSize(), 1), MAX_SEARCH_PAGE_SIZE),
                Sort.by(Sort.Direction.ASC, "scheduledDate"));
        return repository.findBySportIgnoreCaseAndCountryIgnoreCaseAndScheduledDateGreaterThanEqual(
                sport, country, java.time.LocalDate.now().toString(), sorted);
    }
}
