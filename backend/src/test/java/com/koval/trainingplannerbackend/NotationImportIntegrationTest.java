package com.koval.trainingplannerbackend;

import com.fasterxml.jackson.databind.JsonNode;
import com.koval.trainingplannerbackend.mcp.McpNotationTools;
import com.koval.trainingplannerbackend.plan.notation.PlanImportResponse;
import com.koval.trainingplannerbackend.training.notation.dto.BatchImportResponse;
import com.koval.trainingplannerbackend.training.notation.dto.ImportedTraining;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Workouts created from notation — one at a time, by batch, inside a plan, through REST or MCP —
 * must land in the athlete's workout list ({@code GET /api/trainings}), and an invalid text must
 * create nothing.
 */
class NotationImportIntegrationTest extends BaseIntegrationTest {

    private static final String BATCH = """
            # three sports
            RUN | Seuil 3x10 | THRESHOLD | 15min W - 3x(10min 95%) r2min - 10min C
            BIKE | Sweet spot | SWEET_SPOT | 10minW-2x(20min90%)r5min-10minC
            SWIM | Technique | 400m W FR - 8x(50m DRILL +fins /1:10) r15s - 200m C
            """;

    private static final String PLAN = """
            PLAN Bloc FTP | BIKE | start 2027-01-04
            @ss = Sweet spot plan | SWEET_SPOT | 10minW-2x(20min90%)r5min-10minC
            @z2 = Endurance plan | 90min Z2
            W1 Base | tss 300
              TUE @ss
              THU 10minW-5x(3min110%)r3min-10minC
              SAT @z2 ; RUN | Brick run | 20min Z2
            W2-W3 = W1
            W4 Recup
              TUE @z2
            """;

    @Autowired
    private McpNotationTools mcpNotationTools;

    private String token;

    @BeforeEach
    void setup() throws Exception {
        token = loginAthlete("notation-athlete");
        mockMvc.perform(put("/api/auth/settings")
                .header("Authorization", bearer(token))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"ftp\": 250, \"functionalThresholdPace\": 240, \"criticalSwimSpeed\": 100}"));
    }

    @AfterEach
    void clearContext() {
        SecurityContextHolder.clearContext();
    }

    private List<String> workoutListTitles() throws Exception {
        String body = mockMvc.perform(get("/api/trainings").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        List<String> titles = new ArrayList<>();
        objectMapper.readTree(body).forEach(t -> titles.add(t.get("title").asText()));
        return titles;
    }

    private JsonNode postJson(String url, Object body, int expectedStatus) throws Exception {
        String response = mockMvc.perform(post(url)
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().is(expectedStatus))
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(response);
    }

    @Test
    void parse_validNotation_returnsBlocksAndLoad_invalidReturnsErrorWith200() throws Exception {
        JsonNode ok = postJson("/api/trainings/notation/parse",
                Map.of("notation", "10min W - 3x(5min 105%) r2min - 10min C", "sportType", "CYCLING"), 200);
        assertThat(ok.get("blocks")).hasSize(3);
        assertThat(ok.get("blocks").get(1).get("restDurationSeconds").asInt()).isEqualTo(120);
        assertThat(ok.get("estimatedTss").asInt()).isPositive();
        assertThat(ok.get("error").isNull() || ok.get("error").isMissingNode()).isTrue();

        JsonNode bad = postJson("/api/trainings/notation/parse", Map.of("notation", "10min banana"), 200);
        assertThat(bad.get("error").get("message").asText()).contains("banana");
    }

    @Test
    void batchImport_createsEveryWorkout_andTheyAppearInTheWorkoutList() throws Exception {
        JsonNode preview = postJson("/api/trainings/notation/batch/preview", Map.of("text", BATCH), 200);
        assertThat(preview.get("valid").asBoolean()).isTrue();
        assertThat(preview.get("workouts")).hasSize(3);
        assertThat(workoutListTitles()).isEmpty(); // preview creates nothing

        JsonNode created = postJson("/api/trainings/notation/batch", Map.of("text", BATCH), 201);
        assertThat(created.get("trainings")).hasSize(3);

        assertThat(workoutListTitles()).containsExactlyInAnyOrder("Seuil 3x10", "Sweet spot", "Technique");
        String swimId = created.get("trainings").get(2).get("id").asText();
        mockMvc.perform(get("/api/trainings/" + swimId).header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sportType").value("SWIMMING"))
                .andExpect(jsonPath("$.blocks[1].elements[0].strokeType").value("DRILL"))
                .andExpect(jsonPath("$.blocks[1].elements[0].sendOffSeconds").value(70));
    }

    @Test
    void batchImport_withAnInvalidLine_createsNothing() throws Exception {
        String text = BATCH + "BIKE | Broken | 10min 85% banana\n";
        JsonNode preview = postJson("/api/trainings/notation/batch/preview", Map.of("text", text), 200);
        assertThat(preview.get("valid").asBoolean()).isFalse();
        assertThat(preview.get("errors").get(0).get("line").asInt()).isEqualTo(5);

        postJson("/api/trainings/notation/batch", Map.of("text", text), 400);
        assertThat(workoutListTitles()).isEmpty();
    }

    @Test
    void planImport_createsDraftPlanAndItsWorkoutsAppearInTheWorkoutList() throws Exception {
        JsonNode preview = postJson("/api/plans/notation/preview", Map.of("text", PLAN), 200);
        assertThat(preview.get("valid").asBoolean()).isTrue();
        assertThat(preview.get("durationWeeks").asInt()).isEqualTo(4);
        assertThat(preview.get("workouts")).hasSize(4);
        assertThat(workoutListTitles()).isEmpty();

        JsonNode created = postJson("/api/plans/notation", Map.of("text", PLAN), 201);
        // Aliases and the identical inline workouts are created once each.
        assertThat(created.get("trainings")).hasSize(4);
        assertThat(created.get("plannedWorkouts").asInt()).isEqualTo(13); // 3 weeks × 4 + 1

        assertThat(workoutListTitles())
                .containsExactlyInAnyOrder("Sweet spot plan", "Endurance plan", "Bike 47min", "Brick run");

        String planId = created.get("planId").asText();
        mockMvc.perform(get("/api/plans/" + planId).header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DRAFT"))
                .andExpect(jsonPath("$.durationWeeks").value(4))
                .andExpect(jsonPath("$.weeks[0].label").value("Base"))
                .andExpect(jsonPath("$.weeks[2].days.length()").value(3))
                .andExpect(jsonPath("$.weeks[3].label").value("Recup"));
    }

    @Test
    void planImport_linksTheCallersGoal_andRefusesSomeoneElsesWithoutCreatingAnything() throws Exception {
        String goalId = postJson("/api/goals", Map.of("title", "Gent-Wevelgem", "sport", "CYCLING", "priority", "A"),
                201).get("id").asText();
        JsonNode created = postJson("/api/plans/notation", Map.of("text", PLAN, "goalId", goalId), 201);
        mockMvc.perform(get("/api/plans/" + created.get("planId").asText()).header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.goalRaceId").value(goalId));

        String mine = token;
        token = loginAthlete("notation-other-athlete");
        postJson("/api/plans/notation", Map.of("text", PLAN, "goalId", goalId), 403);
        assertThat(workoutListTitles()).isEmpty();
        token = mine;
    }

    @Test
    void planImport_reusesLibraryWorkouts_andFailsWithoutCreatingAnythingOnUnknownTitle() throws Exception {
        postJson("/api/trainings/notation/batch", Map.of("text", "RUN | Long run | 90min Z2"), 201);

        String ok = "PLAN Run | RUN\nW1\n  SUN lib:\"long run\"\n  WED 45min Z2\n";
        JsonNode created = postJson("/api/plans/notation", Map.of("text", ok), 201);
        assertThat(created.get("trainings")).hasSize(1); // only the inline one is new
        assertThat(created.get("plannedWorkouts").asInt()).isEqualTo(2);

        String bad = "PLAN Run | RUN\nW1\n  SUN lib:\"Nope\"\n  WED 30min Z1\n";
        postJson("/api/plans/notation", Map.of("text", bad), 400);
        assertThat(workoutListTitles()).containsExactlyInAnyOrder("Long run", "Run 45min");
    }

    @Test
    void mcpTools_batchAndPlan_landInTheWorkoutList() throws Exception {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                "notation-athlete", null, List.of(new SimpleGrantedAuthority("ROLE_ATHLETE"))));

        Object preview = mcpNotationTools.previewNotation("PLAN", PLAN);
        assertThat(preview).hasFieldOrPropertyWithValue("valid", true);

        Object batch = mcpNotationTools.importTrainingsFromNotation(BATCH, null);
        assertThat(batch).isInstanceOf(BatchImportResponse.class);

        Object plan = mcpNotationTools.createPlanFromNotation(PLAN, null);
        assertThat(plan).isInstanceOf(PlanImportResponse.class);
        assertThat(((PlanImportResponse) plan).trainings()).extracting(ImportedTraining::title)
                .contains("Sweet spot plan", "Brick run");

        Object invalid = mcpNotationTools.importTrainingsFromNotation("RUN | x | 10min banana", null);
        assertThat(invalid).asString().startsWith("Error: nothing was created");

        assertThat(workoutListTitles()).hasSize(7).contains("Seuil 3x10", "Technique", "Endurance plan");
    }
}
