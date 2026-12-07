package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import com.koval.trainingplannerbackend.coach.ScheduledWorkout;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutRepository;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.goal.RaceGoal;
import com.koval.trainingplannerbackend.goal.RaceGoalService;
import com.koval.trainingplannerbackend.plan.PlanWeek;
import com.koval.trainingplannerbackend.plan.TrainingPlan;
import com.koval.trainingplannerbackend.plan.TrainingPlanService;
import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.zone.Zone;
import com.koval.trainingplannerbackend.training.zone.ZoneReferenceType;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Behaviour and access checks of the MCP tools added on top of existing services. */
class McpAddedToolsIntegrationTest extends BaseIntegrationTest {

    @Autowired private McpSchedulingTools schedulingTools;
    @Autowired private McpPlanTools planTools;
    @Autowired private McpGoalTools goalTools;
    @Autowired private McpZoneTools zoneTools;
    @Autowired private ScheduledWorkoutRepository scheduledWorkoutRepository;
    @Autowired private TrainingPlanService planService;
    @Autowired private RaceGoalService raceGoalService;

    @AfterEach
    void clearContext() {
        SecurityContextHolder.clearContext();
    }

    private void authenticateAs(String userId) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                userId, null, List.of(new SimpleGrantedAuthority("ROLE_ATHLETE"))));
    }

    @Test
    void markWorkoutSkipped_givenOwnWorkout_setsSkipped_andRejectsStrangers() {
        ScheduledWorkout sw = new ScheduledWorkout();
        sw.setAthleteId("added-athlete-1");
        sw.setScheduledDate(LocalDate.now());
        sw = scheduledWorkoutRepository.save(sw);
        String id = sw.getId();

        authenticateAs("added-stranger");
        assertThatThrownBy(() -> schedulingTools.markWorkoutSkipped(id))
                .isInstanceOf(ForbiddenOperationException.class);

        authenticateAs("added-athlete-1");
        assertThat(schedulingTools.markWorkoutSkipped(id).status()).isEqualTo("SKIPPED");
    }

    @Test
    void clonePlan_givenOwnPlan_createsDraftCopy() {
        TrainingPlan plan = new TrainingPlan();
        plan.setTitle("Base block");
        plan.setSportType(SportType.CYCLING);
        plan.setDurationWeeks(1);
        PlanWeek week = new PlanWeek();
        week.setWeekNumber(1);
        plan.setWeeks(List.of(week));
        TrainingPlan created = planService.createPlan(plan, "added-athlete-2");

        authenticateAs("added-athlete-2");
        var copy = planTools.clonePlan(created.getId(), null, null);

        assertThat(copy.id()).isNotEqualTo(created.getId());
        assertThat(copy.title()).isEqualTo("Base block (copy)");
        assertThat(copy.status()).isEqualTo("DRAFT");
    }

    @Test
    void listGoals_givenOwnGoals_returnsThem_andRejectsUnrelatedAthleteId() {
        RaceGoal goal = new RaceGoal();
        goal.setTitle("Spring marathon");
        goal.setSport("RUNNING");
        goal.setPriority("A");
        raceGoalService.createGoal("added-athlete-3", goal);

        authenticateAs("added-athlete-3");
        assertThat(goalTools.listGoals(null)).extracting(McpGoalTools.GoalSummary::title)
                .containsExactly("Spring marathon");
        assertThatThrownBy(() -> goalTools.listGoals("added-athlete-1"))
                .isInstanceOf(ForbiddenOperationException.class);
    }

    @Test
    void listZoneSystems_givenCreatedSystem_returnsLeanSummary() {
        authenticateAs("added-coach-1");
        zoneTools.createZoneSystem("My power zones", SportType.CYCLING, ZoneReferenceType.FTP, "FTP", "W",
                List.of(new Zone("Z1", 0, 55, null), new Zone("Z2", 56, 75, null)), null);

        assertThat(zoneTools.listZoneSystems())
                .singleElement()
                .satisfies(z -> {
                    assertThat(z.name()).isEqualTo("My power zones");
                    assertThat(z.zoneCount()).isEqualTo(2);
                    assertThat(z.referenceType()).isEqualTo("FTP");
                });
    }
}
