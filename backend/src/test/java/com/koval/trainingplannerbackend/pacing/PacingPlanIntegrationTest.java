package com.koval.trainingplannerbackend.pacing;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MvcResult;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class PacingPlanIntegrationTest extends BaseIntegrationTest {

    private static final String BIKE_PLAN = """
            {"label": "Nice 70.3", "discipline": "BIKE", "bikeLoops": 1, "runLoops": 1,
             "athleteProfile": {"ftp": 250, "weightKg": 70, "fatigueResistance": 0.6, "windSpeedKmh": 12.0, "windDirectionDeg": 270},
             "plan": {
               "bikeSegments": [
                 {"startDistance": 0, "endDistance": 200, "discipline": "BIKE", "targetPower": 210,
                  "estimatedSpeedKmh": 36.0, "estimatedSegmentTime": 20.0, "cumulativeFatigue": 0.001,
                  "gradient": 0.5, "elevation": 12, "headwindKmh": -8.5},
                 {"startDistance": 200, "endDistance": 400, "discipline": "BIKE", "targetPower": 230,
                  "estimatedSpeedKmh": 30.0, "estimatedSegmentTime": 24.0, "cumulativeFatigue": 0.002,
                  "nutritionSuggestion": "Take 1 gel", "gradient": 3.0, "elevation": 13}
               ],
               "bikeSummary": {"totalDistance": 400, "estimatedTotalTime": 44, "averagePower": 221,
                  "totalCalories": 10, "nutritionPlan": "x", "normalizedPower": 222,
                  "averageHeadwindKmh": -2.1},
               "bikeRouteCoordinates": [{"lat": 43.7, "lon": 7.2, "elevation": 12, "distance": 0}]
             }}
            """;

    private String savePlan(String token) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/pacing/plans")
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(BIKE_PLAN))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").exists())
                .andExpect(jsonPath("$.athleteProfile.windSpeedKmh").value(12.0))
                .andExpect(jsonPath("$.athleteProfile.windDirectionDeg").value(270.0))
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).get("id").asText();
    }

    @Test
    void savedPlan_listGetExportDelete_roundTrip() throws Exception {
        String token = loginAthlete("pacer");
        String id = savePlan(token);

        mockMvc.perform(get("/api/pacing/plans").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].label").value("Nice 70.3"))
                .andExpect(jsonPath("$[0].plan.bikeSummary.normalizedPower").value(222))
                .andExpect(jsonPath("$[0].plan.bikeSegments").doesNotExist());

        mockMvc.perform(get("/api/pacing/plans/" + id).header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.plan.bikeSegments.length()").value(2))
                .andExpect(jsonPath("$.plan.bikeRouteCoordinates.length()").value(1))
                .andExpect(jsonPath("$.plan.bikeSegments[0].headwindKmh").value(-8.5))
                .andExpect(jsonPath("$.plan.bikeSegments[1].headwindKmh").doesNotExist())
                .andExpect(jsonPath("$.plan.bikeSummary.averageHeadwindKmh").value(-2.1));

        mockMvc.perform(get("/api/pacing/plans/" + id + "/export.csv").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", containsString("Nice-70-3.csv")))
                .andExpect(content().string(startsWith(PacingPlanCsvExporter.HEADER)))
                .andExpect(content().string(containsString("\"Take 1 gel\"")))
                .andExpect(content().string(containsString(",36.0,-8.5,20,")));

        mockMvc.perform(delete("/api/pacing/plans/" + id).header("Authorization", bearer(token)))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/pacing/plans/" + id).header("Authorization", bearer(token)))
                .andExpect(status().isNotFound());
    }

    @Test
    void savedPlan_otherUser_cannotReadExportOrDelete() throws Exception {
        String id = savePlan(loginAthlete("owner"));
        String intruder = loginAthlete("intruder");

        mockMvc.perform(get("/api/pacing/plans/" + id).header("Authorization", bearer(intruder)))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/pacing/plans/" + id + "/export.csv").header("Authorization", bearer(intruder)))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/pacing/plans/" + id).header("Authorization", bearer(intruder)))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/pacing/plans").header("Authorization", bearer(intruder)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void savePlan_missingLabel_returns400() throws Exception {
        String token = loginAthlete("pacer");
        mockMvc.perform(post("/api/pacing/plans")
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"discipline\": \"BIKE\", \"plan\": {}}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void context_withoutRidesOrRace_fallsBackToNeutralDefaults() throws Exception {
        String token = loginAthlete("pacer");
        mockMvc.perform(get("/api/pacing/context").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fatigueResistance").value(0.5))
                .andExpect(jsonPath("$.fatigueResistanceSource").value("DEFAULT"))
                .andExpect(jsonPath("$.windSource").value("NONE"));
        mockMvc.perform(get("/api/pacing/defaults").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fatigueResistance").value(0.5));
    }

    @Test
    void generate_swimPlan_returnsSummary_andInvalidDisciplineIs400() throws Exception {
        String token = loginAthlete("pacer");
        String profile = "{\"swimCssSec\": 100, \"swimDistanceM\": 1900}";
        mockMvc.perform(multipart("/api/pacing/generate").param("profile", profile)
                        .param("discipline", "SWIM")
                        .header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.swimSummary").exists());
        mockMvc.perform(multipart("/api/pacing/generate").param("profile", profile)
                        .param("discipline", "ROWING")
                        .header("Authorization", bearer(token)))
                .andExpect(status().isBadRequest());
        mockMvc.perform(multipart("/api/pacing/generate").param("profile", profile)
                        .param("discipline", "BIKE")
                        .header("Authorization", bearer(token)))
                .andExpect(status().isBadRequest());
    }

    /** Straight 4 km course heading due north (bearing 0°). */
    private static MockMultipartFile northboundGpx() {
        StringBuilder gpx = new StringBuilder("<?xml version=\"1.0\"?><gpx><trk><trkseg>");
        for (int i = 0; i <= 40; i++) {
            gpx.append("<trkpt lat=\"").append(43.0 + i * 0.0009).append("\" lon=\"7.0\"><ele>10</ele></trkpt>");
        }
        gpx.append("</trkseg></trk></gpx>");
        return new MockMultipartFile("gpx", "north.gpx", "application/gpx+xml", gpx.toString().getBytes());
    }

    @Test
    void generate_bikeWithWindDirection_reportsHeadwindPerSection_andRejectsBadDirection() throws Exception {
        String token = loginAthlete("pacer");
        String northerly = "{\"ftp\": 250, \"weightKg\": 70, \"targetPowerWatts\": 200,"
                + " \"windSpeedKmh\": 20, \"windDirectionDeg\": 0}";
        mockMvc.perform(multipart("/api/pacing/generate").file(northboundGpx())
                        .param("profile", northerly).param("discipline", "BIKE")
                        .header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bikeSegments[0].headwindKmh").value(20.0))
                .andExpect(jsonPath("$.bikeSummary.averageHeadwindKmh").value(20.0));

        String noWind = "{\"ftp\": 250, \"weightKg\": 70, \"targetPowerWatts\": 200}";
        mockMvc.perform(multipart("/api/pacing/generate").file(northboundGpx())
                        .param("profile", noWind).param("discipline", "BIKE")
                        .header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bikeSegments[0].headwindKmh").doesNotExist());

        String badDirection = "{\"ftp\": 250, \"weightKg\": 70, \"windSpeedKmh\": 20, \"windDirectionDeg\": 400}";
        mockMvc.perform(multipart("/api/pacing/generate").file(northboundGpx())
                        .param("profile", badDirection).param("discipline", "BIKE")
                        .header("Authorization", bearer(token)))
                .andExpect(status().isBadRequest());
    }
}
