package com.koval.trainingplannerbackend.race;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.CacheManager;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Catalog facets only list races that can actually be browsed: a race created by title alone
 * (no sport / country yet) must not surface as a null facet.
 */
class RaceFacetsIntegrationTest extends BaseIntegrationTest {

    @Autowired
    private RaceRepository raceRepository;

    @Autowired
    private CacheManager cacheManager;

    private String token;

    @BeforeEach
    void setup() throws Exception {
        token = loginAthlete("facet-viewer");
        raceRepository.deleteAll();
        cacheManager.getCacheNames().forEach(name -> cacheManager.getCache(name).clear());
    }

    @Test
    void sportFacets_skipRacesWithoutSport() throws Exception {
        raceRepository.save(race("Untitled draft", null, null));
        raceRepository.save(race("Tour of Flanders", "CYCLING", "Belgium"));

        mockMvc.perform(get("/api/races/facets/sports").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].sport").value("CYCLING"));
    }

    @Test
    void countryFacets_skipRacesWithoutCountry() throws Exception {
        raceRepository.save(race("Gravel draft", "CYCLING", null));
        raceRepository.save(race("Tour of Flanders", "CYCLING", "Belgium"));

        mockMvc.perform(get("/api/races/facets/countries").param("sport", "CYCLING")
                        .header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].country").value("Belgium"));
    }

    @Test
    void countryFacets_combineSports_orEverySportWithoutParam() throws Exception {
        raceRepository.save(race("Tour of Flanders", "CYCLING", "Belgium"));
        raceRepository.save(race("Berlin Marathon", "RUNNING", "Germany"));
        raceRepository.save(race("Roth", "TRIATHLON", "Germany"));

        mockMvc.perform(get("/api/races/facets/countries").param("sport", "cycling,RUNNING")
                        .header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)));

        mockMvc.perform(get("/api/races/facets/countries").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].country").value("Germany"))
                .andExpect(jsonPath("$[0].raceCount").value(2));
    }

    @Test
    void browse_combinesSports_andTakesEverySportWithoutParam() throws Exception {
        raceRepository.save(race("Berlin Marathon", "RUNNING", "Germany"));
        raceRepository.save(race("Roth", "TRIATHLON", "Germany"));
        raceRepository.save(race("Rund um Köln", "CYCLING", "Germany"));
        raceRepository.save(race("Tour of Flanders", "CYCLING", "Belgium"));

        mockMvc.perform(get("/api/races/browse").param("sport", "RUNNING").param("sport", "triathlon")
                        .param("country", "germany").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content", hasSize(2)))
                .andExpect(jsonPath("$.totalElements").value(2));

        mockMvc.perform(get("/api/races/browse").param("country", "Germany")
                        .header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content", hasSize(3)));
    }

    private static Race race(String title, String sport, String country) {
        Race race = new Race();
        race.setTitle(title);
        race.setSport(sport);
        race.setCountry(country);
        return race;
    }
}
