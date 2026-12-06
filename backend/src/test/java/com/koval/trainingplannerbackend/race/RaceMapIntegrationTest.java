package com.koval.trainingplannerbackend.race;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.BaseIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.CacheManager;
import org.springframework.data.mongodb.core.MongoTemplate;

import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The catalog map lists upcoming located races, and the bundled catalog imports idempotently. */
class RaceMapIntegrationTest extends BaseIntegrationTest {

    @Autowired
    private RaceRepository raceRepository;

    @Autowired
    private MongoTemplate mongoTemplate;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private CacheManager cacheManager;

    private String token;

    @BeforeEach
    void setup() throws Exception {
        token = loginAthlete("map-viewer");
        raceRepository.deleteAll();
        cacheManager.getCacheNames().forEach(name -> cacheManager.getCache(name).clear());
    }

    @Test
    void mapPins_onlyUpcomingRacesWithCoordinates_sortedByDate() throws Exception {
        String soon = LocalDate.now().plusDays(10).toString();
        String later = LocalDate.now().plusDays(40).toString();
        raceRepository.save(race("Later race", later, 50.85, 4.35));
        raceRepository.save(race("Soon race", soon, 50.47, 4.87));
        raceRepository.save(race("Past race", LocalDate.now().minusDays(3).toString(), 50.0, 4.0));
        raceRepository.save(race("Unplaced race", soon, null, null));

        mockMvc.perform(get("/api/races/map").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].title").value("Soon race"))
                .andExpect(jsonPath("$[0].latitude").value(50.47))
                .andExpect(jsonPath("$[1].title").value("Later race"));
    }

    @Test
    void catalogImport_isIdempotentAndNeverOverwritesCommunityRaces() {
        Race community = race("TREK Antwerp Marathon", "2025-10-19", null, null);
        community.setCreatedBy("someone");
        raceRepository.save(community);

        RaceCatalogImport catalogImport = new RaceCatalogImport(mongoTemplate, objectMapper, cacheManager,
                new RaceGeocoder(false));
        assertThat(catalogImport.run()).isTrue();
        long afterFirst = raceRepository.count();
        assertThat(catalogImport.run()).isTrue();
        assertThat(raceRepository.count()).isEqualTo(afterFirst).isGreaterThan(100);

        List<Race> antwerp = raceRepository.findByTitleContainingIgnoreCase("TREK Antwerp Marathon");
        assertThat(antwerp).hasSize(1);
        Race merged = antwerp.getFirst();
        assertThat(merged.getCreatedBy()).isEqualTo("someone");
        assertThat(merged.getCatalogKey()).isNull();
        assertThat(merged.getDistance()).isEqualTo("42.195 km");
        assertThat(merged.getScheduledDate()).startsWith("2027");
    }

    private static Race race(String title, String date, Double lat, Double lng) {
        Race race = new Race();
        race.setTitle(title);
        race.setSport("RUNNING");
        race.setCountry("Belgium");
        race.setScheduledDate(date);
        race.setLatitude(lat);
        race.setLongitude(lng);
        return race;
    }
}
