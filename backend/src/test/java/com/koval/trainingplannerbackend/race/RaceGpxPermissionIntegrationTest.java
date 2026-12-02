package com.koval.trainingplannerbackend.race;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

import java.nio.charset.StandardCharsets;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * GPX upload/replace/delete on races is restricted to the race creator. Races without a creator
 * (legacy catalog entries) accept a first upload for an empty discipline only.
 */
class RaceGpxPermissionIntegrationTest extends BaseIntegrationTest {

    private static final String GPX_A = "<gpx version=\"1.1\"><trk><name>A</name></trk></gpx>";
    private static final String GPX_B = "<gpx version=\"1.1\"><trk><name>B</name></trk></gpx>";

    @Autowired
    private RaceRepository raceRepository;

    private String creatorToken;
    private String otherToken;

    @BeforeEach
    void setup() throws Exception {
        creatorToken = loginAthlete("creator");
        otherToken = loginAthlete("intruder");
    }

    @Test
    void uploadGpx_byCreator_succeedsAndCanBeReplaced() throws Exception {
        String raceId = createRace(creatorToken);

        upload(creatorToken, raceId, GPX_A).andExpect(status().isOk());
        upload(creatorToken, raceId, GPX_B).andExpect(status().isOk());

        download(raceId).andExpect(content().string(GPX_B));
    }

    @Test
    void uploadGpx_byNonCreator_returns403AndKeepsExistingGpx() throws Exception {
        String raceId = createRace(creatorToken);
        upload(creatorToken, raceId, GPX_A).andExpect(status().isOk());

        upload(otherToken, raceId, GPX_B)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("RACE_GPX_FORBIDDEN"));

        download(raceId).andExpect(content().string(GPX_A));
    }

    @Test
    void uploadGpx_byNonCreatorOnEmptyOwnedRace_returns403() throws Exception {
        String raceId = createRace(creatorToken);

        upload(otherToken, raceId, GPX_A).andExpect(status().isForbidden());
    }

    @Test
    void deleteGpx_byNonCreator_returns403_byCreator_returns204() throws Exception {
        String raceId = createRace(creatorToken);
        upload(creatorToken, raceId, GPX_A).andExpect(status().isOk());

        mockMvc.perform(delete("/api/races/" + raceId + "/gpx/bike")
                        .header("Authorization", bearer(otherToken)))
                .andExpect(status().isForbidden());
        download(raceId).andExpect(status().isOk());

        mockMvc.perform(delete("/api/races/" + raceId + "/gpx/bike")
                        .header("Authorization", bearer(creatorToken)))
                .andExpect(status().isNoContent());
        download(raceId).andExpect(status().isNotFound());
    }

    @Test
    void uploadGpx_onOwnerlessRace_allowsFirstUploadOnlyThenForbidsReplaceAndDelete() throws Exception {
        Race legacy = new Race();
        legacy.setTitle("Legacy catalog race");
        legacy.setSport("CYCLING");
        String raceId = raceRepository.save(legacy).getId();

        upload(otherToken, raceId, GPX_A).andExpect(status().isOk());
        upload(creatorToken, raceId, GPX_B).andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/races/" + raceId + "/gpx/bike")
                        .header("Authorization", bearer(otherToken)))
                .andExpect(status().isForbidden());

        download(raceId).andExpect(content().string(GPX_A));
    }

    @Test
    void aiComplete_byNonCreator_returns403() throws Exception {
        String raceId = createRace(creatorToken);

        mockMvc.perform(post("/api/races/" + raceId + "/ai-complete")
                        .header("Authorization", bearer(otherToken)))
                .andExpect(status().isForbidden());
    }

    @Test
    void uploadGpx_unknownRace_returns404() throws Exception {
        upload(creatorToken, "000000000000000000000000", GPX_A).andExpect(status().isNotFound());
    }

    private String createRace(String token) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/races")
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title": "GPX Permission Race", "sport": "CYCLING"}
                                """))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).get("id").asText();
    }

    private ResultActions upload(String token, String raceId, String gpx) throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "course.gpx", "application/gpx+xml",
                gpx.getBytes(StandardCharsets.UTF_8));
        return mockMvc.perform(multipart("/api/races/" + raceId + "/gpx/bike")
                .file(file)
                .header("Authorization", bearer(token)));
    }

    private ResultActions download(String raceId) throws Exception {
        return mockMvc.perform(get("/api/races/" + raceId + "/gpx/bike")
                .header("Authorization", bearer(creatorToken)));
    }
}
