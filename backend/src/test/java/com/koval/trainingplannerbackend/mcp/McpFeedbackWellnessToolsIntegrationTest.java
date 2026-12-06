package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.coach.ScheduleStatus;
import com.koval.trainingplannerbackend.coach.ScheduledWorkout;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutRepository;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.wellness.dto.WellnessEntryResponse;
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

/** MCP tools for workout feedback, wellness, heart-rate references, threshold history and goal dates. */
class McpFeedbackWellnessToolsIntegrationTest extends BaseIntegrationTest {

    @Autowired private McpSchedulingTools schedulingTools;
    @Autowired private McpWellnessTools wellnessTools;
    @Autowired private McpProfileTools profileTools;
    @Autowired private McpGoalTools goalTools;
    @Autowired private ScheduledWorkoutRepository scheduledWorkoutRepository;
    @Autowired private UserRepository userRepository;

    @AfterEach
    void clearContext() {
        SecurityContextHolder.clearContext();
    }

    private void authenticateAs(String userId) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                userId, null, List.of(new SimpleGrantedAuthority("ROLE_ATHLETE"))));
    }

    private void saveUser(String id) {
        User user = new User();
        user.setId(id);
        user.setDisplayName(id);
        userRepository.save(user);
    }

    @Test
    void saveWorkoutFeedback_givenOwnWorkout_returnsFeedback_andRejectsStrangers() {
        ScheduledWorkout sw = new ScheduledWorkout();
        sw.setAthleteId("fb-athlete");
        sw.setScheduledDate(LocalDate.now());
        sw.setStatus(ScheduleStatus.COMPLETED);
        String id = scheduledWorkoutRepository.save(sw).getId();

        authenticateAs("fb-stranger");
        assertThatThrownBy(() -> schedulingTools.saveWorkoutFeedback(id, 4, null, null))
                .isInstanceOf(ForbiddenOperationException.class);

        authenticateAs("fb-athlete");
        McpSchedulingTools.ScheduleSummary saved = schedulingTools.saveWorkoutFeedback(id, 4, 7, "Legs heavy");
        assertThat(saved.feedback()).isEqualTo(new McpSchedulingTools.FeedbackSummary(4, 7, "Legs heavy"));
        assertThat(schedulingTools.getScheduledWorkoutDetail(id).feedback().rpe()).isEqualTo(7);
    }

    @Test
    void logWellness_givenPartialUpdates_keepsEarlierValues_andValidatesRanges() {
        authenticateAs("wellness-athlete");
        LocalDate day = LocalDate.now().minusDays(1);

        wellnessTools.logWellness(day, 62.0, 48, null, null, null, null, null, null, null);
        WellnessEntryResponse merged = wellnessTools.logWellness(day, null, null, 7.5, 4, null, null, null, null, null);

        assertThat(merged.hrvRmssd()).isEqualTo(62.0);
        assertThat(merged.restingHr()).isEqualTo(48);
        assertThat(merged.sleepHours()).isEqualTo(7.5);
        assertThat(merged.sleepQuality()).isEqualTo(4);
        assertThatThrownBy(() -> wellnessTools.logWellness(day, null, null, null, 9, null, null, null, null, null))
                .isInstanceOf(ValidationException.class);
        assertThat(wellnessTools.getWellnessTrend(day, null).latest().restingHr()).isEqualTo(48);
    }

    @Test
    void updateProfile_givenHeartRate_setsIt_andRecordsThresholdHistory() {
        saveUser("hr-athlete");
        authenticateAs("hr-athlete");

        McpProfileTools.UserProfile profile = profileTools.updateProfile(null, null, null, null, 190, 172, null);

        assertThat(profile.maxHr()).isEqualTo(190);
        assertThat(profile.lthr()).isEqualTo(172);
        assertThat(profileTools.getThresholdHistory(null))
                .extracting(McpProfileTools.ThresholdHistoryEntrySummary::type)
                .contains("MAX_HR", "LTHR");
        assertThatThrownBy(() -> profileTools.getThresholdHistory("someone-else"))
                .isInstanceOf(ForbiddenOperationException.class);
    }

    @Test
    void createGoal_givenTargetDateWithoutRace_usesItAsGoalDate() {
        authenticateAs("goal-date-athlete");
        LocalDate date = LocalDate.now().plusDays(30);

        McpGoalTools.GoalSummary created = goalTools.createGoal("Hour record", "CYCLING", "A", null, null, date);
        assertThat(created.raceDate()).isEqualTo(date.toString());
        assertThat(created.daysUntil()).isEqualTo(30);

        McpGoalTools.GoalSummary moved = goalTools.updateGoal(created.id(), null, null, null, null, null,
                date.plusDays(7));
        assertThat(moved.raceDate()).isEqualTo(date.plusDays(7).toString());
    }
}
