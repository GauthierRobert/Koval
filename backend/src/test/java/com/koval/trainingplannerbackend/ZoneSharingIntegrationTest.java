package com.koval.trainingplannerbackend;

import com.fasterxml.jackson.databind.JsonNode;
import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.zone.Zone;
import com.koval.trainingplannerbackend.training.zone.ZoneReferenceType;
import com.koval.trainingplannerbackend.training.zone.ZoneSystem;
import com.koval.trainingplannerbackend.training.zone.ZoneSystemRepository;
import com.koval.trainingplannerbackend.training.zone.ZoneSystemService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.CacheManager;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * End-to-end flows for zone systems and custom zone reference values: sharing between a coach
 * and their athletes, between club coaches and club members, default-per-sport uniqueness,
 * validation, and the athlete's per-system custom reference values.
 */
class ZoneSharingIntegrationTest extends BaseIntegrationTest {

    @Autowired private CacheManager cacheManager;
    @Autowired private ZoneSystemRepository zoneSystemRepository;
    @Autowired private ZoneSystemService zoneSystemService;

    private String coachToken;
    private String athleteToken;
    private String strangerToken;

    @BeforeEach
    void setup() throws Exception {
        super.cleanDatabase();
        cacheManager.getCacheNames().forEach(name -> cacheManager.getCache(name).clear());
        coachToken = loginCoach("zcoach");
        athleteToken = loginAthlete("zathlete");
        strangerToken = loginAthlete("zstranger");
    }

    // --- Coach ↔ athlete sharing ---

    @Test
    @DisplayName("Coach's zone systems are visible to their athletes, never to strangers")
    void coachZones_givenCoachedAthlete_visibleToAthleteOnly() throws Exception {
        String zoneId = createZoneSystem(coachToken, "Coach Power", "CYCLING", "FTP", false);
        linkCoachAndAthlete();

        mockMvc.perform(get("/api/zones/my-zones").header("Authorization", bearer(athleteToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].id", hasItem(zoneId)));
        mockMvc.perform(get("/api/zones/" + zoneId).header("Authorization", bearer(athleteToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Coach Power"));

        mockMvc.perform(get("/api/zones/my-zones").header("Authorization", bearer(strangerToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].id", not(hasItem(zoneId))));
        mockMvc.perform(get("/api/zones/" + zoneId).header("Authorization", bearer(strangerToken)))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("A zone system created after the athlete listed their zones shows up immediately")
    void myZones_givenNewCoachSystem_notServedFromStaleCache() throws Exception {
        linkCoachAndAthlete();
        mockMvc.perform(get("/api/zones/my-zones").header("Authorization", bearer(athleteToken)))
                .andExpect(status().isOk());

        String zoneId = createZoneSystem(coachToken, "Late Power", "CYCLING", "FTP", false);
        mockMvc.perform(get("/api/zones/my-zones").header("Authorization", bearer(athleteToken)))
                .andExpect(jsonPath("$[*].id", hasItem(zoneId)));

        mockMvc.perform(delete("/api/zones/coach/" + zoneId).header("Authorization", bearer(coachToken)))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/zones/my-zones").header("Authorization", bearer(athleteToken)))
                .andExpect(jsonPath("$[*].id", not(hasItem(zoneId))));
    }

    @Test
    @DisplayName("Only the owner can update, delete or change the default of a zone system")
    void mutations_givenNonOwner_forbidden() throws Exception {
        String zoneId = createZoneSystem(coachToken, "Mine", "CYCLING", "FTP", false);
        linkCoachAndAthlete();
        String otherCoach = loginCoach("zcoach2");

        for (String token : List.of(athleteToken, otherCoach)) {
            mockMvc.perform(put("/api/zones/coach/" + zoneId)
                            .header("Authorization", bearer(token))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(zoneJson("Hijacked", "CYCLING", "FTP", false)))
                    .andExpect(status().isForbidden());
            mockMvc.perform(put("/api/zones/coach/" + zoneId + "/default?value=true")
                            .header("Authorization", bearer(token)))
                    .andExpect(status().isForbidden());
            mockMvc.perform(delete("/api/zones/coach/" + zoneId).header("Authorization", bearer(token)))
                    .andExpect(status().isForbidden());
        }
        assertThat(zoneSystemRepository.findById(zoneId)).get()
                .extracting(ZoneSystem::getName).isEqualTo("Mine");
    }

    // --- Club sharing ---

    @Test
    @DisplayName("Club owner's zone systems are shared with active club members, not after they leave")
    void clubZones_givenActiveMember_visibleUntilLeaving() throws Exception {
        String zoneId = createZoneSystem(coachToken, "Club Run", "RUNNING", "THRESHOLD_PACE", false);
        String clubId = createPublicClub(coachToken);

        mockMvc.perform(get("/api/zones/" + zoneId).header("Authorization", bearer(strangerToken)))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/clubs/" + clubId + "/join").header("Authorization", bearer(strangerToken)))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/zones/my-zones").header("Authorization", bearer(strangerToken)))
                .andExpect(jsonPath("$[*].id", hasItem(zoneId)));
        mockMvc.perform(get("/api/zones/" + zoneId).header("Authorization", bearer(strangerToken)))
                .andExpect(status().isOk());

        mockMvc.perform(delete("/api/clubs/" + clubId + "/leave").header("Authorization", bearer(strangerToken)))
                .andExpect(status().is2xxSuccessful());
        mockMvc.perform(get("/api/zones/" + zoneId).header("Authorization", bearer(strangerToken)))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/zones/my-zones").header("Authorization", bearer(strangerToken)))
                .andExpect(jsonPath("$[*].id", not(hasItem(zoneId))));
    }

    @Test
    @DisplayName("Zone systems an athlete owns (e.g. created through MCP) are listed in their zones")
    void myZones_givenAthleteOwnedSystem_listed() throws Exception {
        ZoneSystem own = new ZoneSystem();
        own.setCoachId("zathlete");
        own.setName("My own swim zones");
        own.setSportType(SportType.SWIMMING);
        own.setReferenceType(ZoneReferenceType.CSS);
        own.setZones(List.of(new Zone("Z1", 80, 90, null), new Zone("Z2", 91, 110, null)));
        String id = zoneSystemService.createZoneSystem(own).getId();

        mockMvc.perform(get("/api/zones/my-zones").header("Authorization", bearer(athleteToken)))
                .andExpect(jsonPath("$[*].id", hasItem(id)));
    }

    // --- Default per sport ---

    @Test
    @DisplayName("Only one zone system per sport stays default, whichever endpoint sets it")
    void defaultForSport_givenSeveralWays_staysUnique() throws Exception {
        String a = createZoneSystem(coachToken, "A", "CYCLING", "FTP", true);
        String b = createZoneSystem(coachToken, "B", "CYCLING", "FTP", true);
        assertSingleDefault(SportType.CYCLING, b);

        // Update with defaultForSport=true
        mockMvc.perform(put("/api/zones/coach/" + a)
                        .header("Authorization", bearer(coachToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(zoneJson("A", "CYCLING", "FTP", true)))
                .andExpect(status().isOk());
        assertSingleDefault(SportType.CYCLING, a);

        // Moving a default system to another sport must not create two defaults there
        String run = createZoneSystem(coachToken, "Run", "RUNNING", "THRESHOLD_PACE", true);
        mockMvc.perform(put("/api/zones/coach/" + a)
                        .header("Authorization", bearer(coachToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(zoneJson("A", "RUNNING", "THRESHOLD_PACE", true)))
                .andExpect(status().isOk());
        assertSingleDefault(SportType.RUNNING, a);
        assertThat(zoneSystemRepository.findById(run)).get()
                .extracting(ZoneSystem::getDefaultForSport).isEqualTo(false);

        // A training resolved against the default still saves (no duplicate-result error)
        mockMvc.perform(post("/api/trainings")
                        .header("Authorization", bearer(coachToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title": "Z2 run", "sportType": "RUNNING", "trainingType": "ENDURANCE",
                                 "blocks": [{"type": "STEADY", "durationSeconds": 1800, "label": "Z2", "zoneTarget": "Z2"}]}
                                """))
                .andExpect(status().isCreated());
    }

    // --- Validation ---

    @Test
    @DisplayName("Malformed zone systems are rejected with 400")
    void create_givenInvalidPayload_badRequest() throws Exception {
        for (String body : List.of(
                """
                {"name": "No zones", "sportType": "CYCLING", "referenceType": "FTP", "zones": []}
                """,
                """
                {"name": "Null zones", "sportType": "CYCLING", "referenceType": "FTP"}
                """,
                """
                {"name": " ", "sportType": "CYCLING", "referenceType": "FTP", "zones": [{"label": "Z1", "low": 0, "high": 50}]}
                """,
                """
                {"name": "Inverted", "sportType": "CYCLING", "referenceType": "FTP", "zones": [{"label": "Z1", "low": 60, "high": 50}]}
                """,
                """
                {"name": "Unordered", "sportType": "CYCLING", "referenceType": "FTP",
                 "zones": [{"label": "Z2", "low": 56, "high": 75}, {"label": "Z1", "low": 0, "high": 55}]}
                """,
                """
                {"name": "No ref", "sportType": "CYCLING", "zones": [{"label": "Z1", "low": 0, "high": 50}]}
                """)) {
            mockMvc.perform(post("/api/zones/coach")
                            .header("Authorization", bearer(coachToken))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(body))
                    .andExpect(status().isBadRequest());
        }
        String id = createZoneSystem(coachToken, "Valid", "CYCLING", "FTP", false);
        mockMvc.perform(put("/api/zones/coach/" + id)
                        .header("Authorization", bearer(coachToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name": "Valid", "sportType": "CYCLING", "referenceType": "FTP"}
                                """))
                .andExpect(status().isBadRequest());
    }

    // --- Custom reference values ---

    @Test
    @DisplayName("Athlete sets a custom reference for a shared CUSTOM system; the coach sees it")
    void customReference_givenSharedCustomSystem_storedAndVisibleToCoach() throws Exception {
        String customId = createCustomZoneSystem(coachToken);
        linkCoachAndAthlete();

        setZoneReference(athleteToken, customId, 320).andExpect(status().isOk());

        mockMvc.perform(get("/api/auth/me").header("Authorization", bearer(athleteToken)))
                .andExpect(jsonPath("$.customZoneReferenceValues." + customId).value(320));
        mockMvc.perform(get("/api/coach/athletes").header("Authorization", bearer(coachToken)))
                .andExpect(jsonPath("$[0].customZoneReferenceValues." + customId).value(320));
    }

    @Test
    @DisplayName("Custom reference is refused for unknown, inaccessible or non-CUSTOM systems and bad values")
    void customReference_givenInvalidTarget_rejected() throws Exception {
        String customId = createCustomZoneSystem(coachToken);
        String ftpId = createZoneSystem(coachToken, "FTP based", "CYCLING", "FTP", false);

        setZoneReference(strangerToken, customId, 300).andExpect(status().isForbidden());
        setZoneReference(strangerToken, "does-not-exist", 300).andExpect(status().isNotFound());

        linkCoachAndAthlete();
        setZoneReference(athleteToken, ftpId, 300).andExpect(status().isBadRequest());
        setZoneReference(athleteToken, customId, 0).andExpect(status().isBadRequest());
        setZoneReference(athleteToken, customId, -5).andExpect(status().isBadRequest());

        mockMvc.perform(get("/api/auth/me").header("Authorization", bearer(strangerToken)))
                .andExpect(jsonPath("$.customZoneReferenceValues").isEmpty());
    }

    @Test
    @DisplayName("Settings can clear a custom reference (null) and reject unsafe keys or values")
    void settings_givenCustomValues_clearAndValidate() throws Exception {
        String customId = createCustomZoneSystem(coachToken);
        linkCoachAndAthlete();
        setZoneReference(athleteToken, customId, 300).andExpect(status().isOk());

        mockMvc.perform(put("/api/auth/settings")
                        .header("Authorization", bearer(athleteToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"ftp": 250, "customZoneReferenceValues": {"%s": null}}
                                """.formatted(customId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.customZoneReferenceValues." + customId).doesNotExist());

        for (String bad : List.of("{\"a.b\": 10}", "{\"$where\": 10}", "{\"%s\": 0}".formatted(customId))) {
            mockMvc.perform(put("/api/auth/settings")
                            .header("Authorization", bearer(athleteToken))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"ftp\": 250, \"customZoneReferenceValues\": " + bad + "}"))
                    .andExpect(status().isBadRequest());
        }
    }

    @Test
    @DisplayName("Deleting a CUSTOM zone system removes the athletes' reference values for it")
    void delete_givenAthleteReferences_cleanedUp() throws Exception {
        String customId = createCustomZoneSystem(coachToken);
        linkCoachAndAthlete();
        setZoneReference(athleteToken, customId, 300).andExpect(status().isOk());

        mockMvc.perform(delete("/api/zones/coach/" + customId).header("Authorization", bearer(coachToken)))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/auth/me").header("Authorization", bearer(athleteToken)))
                .andExpect(jsonPath("$.customZoneReferenceValues." + customId).doesNotExist());
    }

    // --- Trainings referencing zone systems ---

    @Test
    @DisplayName("A training may only reference a zone system its author can access")
    void training_givenZoneSystemId_accessChecked() throws Exception {
        String zoneId = createZoneSystem(coachToken, "Coach Power", "CYCLING", "FTP", false);
        String body = """
                {"title": "Sweet spot", "sportType": "CYCLING", "trainingType": "THRESHOLD",
                 "zoneSystemId": "%s",
                 "blocks": [{"type": "STEADY", "durationSeconds": 1200, "label": "Z3", "zoneTarget": "Z3"}]}
                """.formatted(zoneId);

        mockMvc.perform(post("/api/trainings")
                        .header("Authorization", bearer(strangerToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isForbidden());

        linkCoachAndAthlete();
        mockMvc.perform(post("/api/trainings")
                        .header("Authorization", bearer(athleteToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.zoneSystemId").value(zoneId));

        // Updating a stranger's own training to point at the coach's system is refused too
        MvcResult own = mockMvc.perform(post("/api/trainings")
                        .header("Authorization", bearer(strangerToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title": "Own", "sportType": "CYCLING", "trainingType": "ENDURANCE",
                                 "blocks": [{"type": "STEADY", "durationSeconds": 600, "label": "Easy", "intensityTarget": 60}]}
                                """))
                .andExpect(status().isCreated())
                .andReturn();
        String trainingId = json(own).get("id").asText();
        mockMvc.perform(put("/api/trainings/" + trainingId)
                        .header("Authorization", bearer(strangerToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"zoneSystemId\": \"" + zoneId + "\"}"))
                .andExpect(status().isForbidden());
    }

    // --- Helpers ---

    private void assertSingleDefault(SportType sport, String expectedId) {
        List<ZoneSystem> defaults = zoneSystemRepository.findByCoachIdAndDefaultForSportTrue("zcoach").stream()
                .filter(z -> z.getSportType() == sport)
                .toList();
        assertThat(defaults).extracting(ZoneSystem::getId).containsExactly(expectedId);
    }

    private org.springframework.test.web.servlet.ResultActions setZoneReference(String token, String zoneId, int value)
            throws Exception {
        return mockMvc.perform(patch("/api/auth/me/zone-reference")
                .header("Authorization", bearer(token))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"zoneSystemId\": \"" + zoneId + "\", \"value\": " + value + "}"));
    }

    private String zoneJson(String name, String sport, String ref, boolean isDefault) {
        return """
                {"name": "%s", "sportType": "%s", "referenceType": "%s", "defaultForSport": %s,
                 "zones": [
                   {"label": "Z1", "low": 0, "high": 55, "description": "Recovery"},
                   {"label": "Z2", "low": 56, "high": 75, "description": "Endurance"},
                   {"label": "Z3", "low": 76, "high": 90, "description": "Tempo"},
                   {"label": "Z4", "low": 91, "high": 105, "description": "Threshold"}
                 ]}
                """.formatted(name, sport, ref, isDefault);
    }

    private String createZoneSystem(String token, String name, String sport, String ref, boolean isDefault)
            throws Exception {
        MvcResult result = mockMvc.perform(post("/api/zones/coach")
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(zoneJson(name, sport, ref, isDefault)))
                .andExpect(status().isOk())
                .andReturn();
        return json(result).get("id").asText();
    }

    private String createCustomZoneSystem(String token) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/zones/coach")
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name": "Critical Power", "sportType": "CYCLING", "referenceType": "CUSTOM",
                                 "referenceName": "CP", "referenceUnit": "W",
                                 "zones": [{"label": "Below CP", "low": 0, "high": 99},
                                           {"label": "Above CP", "low": 100, "high": 150}]}
                                """))
                .andExpect(status().isOk())
                .andReturn();
        return json(result).get("id").asText();
    }

    private String createPublicClub(String token) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/clubs")
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name": "Zone Club", "description": "d", "location": "Lyon", "visibility": "PUBLIC"}
                                """))
                .andExpect(status().isOk())
                .andReturn();
        return json(result).get("id").asText();
    }

    private void linkCoachAndAthlete() throws Exception {
        MvcResult group = mockMvc.perform(post("/api/groups")
                        .header("Authorization", bearer(coachToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\": \"Zones\", \"maxAthletes\": 10}"))
                .andReturn();
        MvcResult invite = mockMvc.perform(post("/api/coach/invite-codes")
                        .header("Authorization", bearer(coachToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"groups\": [\"" + json(group).get("id").asText() + "\"], \"maxUses\": 5}"))
                .andExpect(status().isOk())
                .andReturn();
        mockMvc.perform(post("/api/coach/redeem-invite")
                        .header("Authorization", bearer(athleteToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\": \"" + json(invite).get("code").asText() + "\"}"))
                .andExpect(status().isOk());
    }

    private JsonNode json(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }
}
