package com.koval.trainingplannerbackend.plan.ai;

import com.koval.trainingplannerbackend.config.RequestRateLimiter;
import com.koval.trainingplannerbackend.config.exceptions.ExternalServiceException;
import com.koval.trainingplannerbackend.config.exceptions.RateLimitException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.goal.RaceGoalResponse;
import com.koval.trainingplannerbackend.goal.RaceGoalService;
import com.koval.trainingplannerbackend.plan.notation.PlanNotationService;
import com.koval.trainingplannerbackend.plan.notation.PlanPreviewResponse;
import com.koval.trainingplannerbackend.training.notation.NotationThresholds;
import com.koval.trainingplannerbackend.training.notation.TrainingNotationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class PlanGenerationServiceTest {

    private static final String PLAN = "PLAN Road to Gent | BIKE | start 2027-01-04\nW1\n  TUE 1h Z2";
    private static final PlanPreviewResponse PREVIEW =
            new PlanPreviewResponse("Road to Gent", "CYCLING", "2027-01-04", 1, List.of(), List.of(), List.of(), true);

    private final PlanTextGenerator generator = mock(PlanTextGenerator.class);
    private final PlanNotationService planNotation = mock(PlanNotationService.class);
    private final TrainingNotationService notation = mock(TrainingNotationService.class);
    private final RaceGoalService goals = mock(RaceGoalService.class);
    private final Clock clock = Clock.fixed(Instant.parse("2026-12-08T10:00:00Z"), ZoneOffset.UTC);
    private PlanGenerationService service;

    @BeforeEach
    void setUp() {
        service = new PlanGenerationService(generator, planNotation, notation, goals, new RequestRateLimiter(), clock);
        when(notation.thresholdsFor("u1")).thenReturn(new NotationThresholds(260, 255, null));
        when(planNotation.preview(anyString(), eq("u1"))).thenReturn(PREVIEW);
    }

    @Test
    void generate_sendsPlanPromptAndAnswers_previewsTheCodeBlock() {
        when(generator.generate(anyString(), anyString()))
                .thenReturn("```koval-plan\n" + PLAN + "\n```\n\nThree build weeks, then a taper.");

        PlanGenerationResponse res = service.generate(request(LocalDate.of(2027, 1, 6), LocalDate.of(2027, 3, 28)), "u1");

        assertThat(res.text()).isEqualTo(PLAN);
        assertThat(res.explanation()).isEqualTo("Three build weeks, then a taper.");
        assertThat(res.preview()).isSameAs(PREVIEW);
        assertThat(res.goalId()).isNull();
        verify(planNotation).preview(PLAN, "u1");
        verify(goals, never()).getGoal(anyString(), anyString());

        ArgumentCaptor<String> system = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> user = ArgumentCaptor.forClass(String.class);
        verify(generator).generate(system.capture(), user.capture());
        assertThat(system.getValue())
                .contains("## Make the plan varied")
                .contains("Never ask a question");
        assertThat(user.getValue())
                .contains("Today: 2026-12-08")
                .contains("Language of the plan texts: French")
                .contains("Plan start (Monday): 2027-01-04")
                .contains("Race: Gent-Wevelgem cyclo")
                .contains("Race date: 2027-03-28 (SUNDAY, week 12 of the plan)")
                .contains("Training days: TUE, THU, SAT, SUN")
                .contains("Weekly hours available during the plan: 8.5 h/week")
                .contains("FTP: 260 W")
                .contains("Run threshold pace: 4:15/km")
                .contains("Swim CSS: not set");
    }

    @Test
    void generate_withGoal_sendsItsDetailsAndLinksIt() {
        when(generator.generate(anyString(), anyString())).thenReturn(PLAN);
        when(goals.getGoal("g1", "u1")).thenReturn(new RaceGoalResponse("g1", "u1", "Gent-Wevelgem", "CYCLING",
                "A", "200 km", "Ypres", null, "under 7h", null, null, null, null, null, "2027-03-28"));

        PlanGenerationResponse res = service.generate(request("g1", LocalDate.of(2027, 1, 4), null), "u1");

        assertThat(res.goalId()).isEqualTo("g1");
        ArgumentCaptor<String> user = ArgumentCaptor.forClass(String.class);
        verify(generator).generate(anyString(), user.capture());
        assertThat(user.getValue())
                .contains("Goal this plan prepares: Gent-Wevelgem")
                .contains("Goal date: 2027-03-28");
    }

    @Test
    void generate_goalOfSomeoneElse_failsBeforeCallingTheModel() {
        when(goals.getGoal("other", "u1")).thenThrow(new ResourceNotFoundException("Goal not found"));

        assertThatThrownBy(() -> service.generate(request("other", LocalDate.of(2027, 1, 4), null), "u1"))
                .isInstanceOf(ResourceNotFoundException.class);
        verify(generator, never()).generate(anyString(), anyString());
    }

    @Test
    void generate_raceBeforeStart_rejectedWithoutCallingTheModel() {
        assertThatThrownBy(() -> service.generate(request(LocalDate.of(2027, 1, 4), LocalDate.of(2026, 12, 20)), "u1"))
                .isInstanceOf(ValidationException.class);
        verify(generator, never()).generate(anyString(), anyString());
    }

    @Test
    void generate_raceAfterPlanEnd_rejected() {
        assertThatThrownBy(() -> service.generate(request(LocalDate.of(2027, 1, 4), LocalDate.of(2027, 4, 5)), "u1"))
                .isInstanceOf(ValidationException.class);
    }

    @Test
    void generate_limitedPerDay() {
        when(generator.generate(anyString(), anyString())).thenReturn(PLAN);
        for (int i = 0; i < PlanGenerationService.MAX_PER_DAY; i++) {
            service.generate(request(LocalDate.of(2027, 1, 4), null), "u1");
        }
        assertThatThrownBy(() -> service.generate(request(LocalDate.of(2027, 1, 4), null), "u1"))
                .isInstanceOf(RateLimitException.class);
    }

    @Test
    void generate_dropsTheWeekTargetsTheModelWrote() {
        when(generator.generate(anyString(), anyString())).thenReturn("""
                ```koval-plan
                PLAN Road to Gent | BIKE | start 2027-01-04
                W1 Base 1 | tss 420
                  TUE 1h Z2
                W2-W3 Build | TSS: 450
                  TUE 1h Z2
                W4 = W1 | tss 300
                ```
                Three build weeks.""");

        PlanGenerationResponse res = service.generate(request(LocalDate.of(2027, 1, 4), null), "u1");

        String expected = """
                PLAN Road to Gent | BIKE | start 2027-01-04
                W1 Base 1
                  TUE 1h Z2
                W2-W3 Build
                  TUE 1h Z2
                W4 = W1""";
        assertThat(res.text()).isEqualTo(expected);
        verify(planNotation).preview(expected, "u1");
    }

    @Test
    void withoutWeekTargets_keepsWorkoutLinesAndLineEndings() {
        String text = "W1 | tss 300\r\n  SAT BIKE | Long | ENDURANCE | 3h Z2\r\nSEM 2 Repos | tss 120";

        assertThat(PlanGenerationService.withoutWeekTargets(text))
                .isEqualTo("W1\r\n  SAT BIKE | Long | ENDURANCE | 3h Z2\r\nSEM 2 Repos");
    }

    @Test
    void split_bareNotation_isTheWholeAnswer() {
        assertThat(PlanGenerationService.split(PLAN)).isEqualTo(new PlanGenerationService.Split(PLAN, ""));
    }

    @Test
    void split_noPlan_fails() {
        assertThatThrownBy(() -> PlanGenerationService.split("Sorry, I cannot help."))
                .isInstanceOf(ExternalServiceException.class);
    }

    private static PlanGenerationRequest request(LocalDate start, LocalDate raceDate) {
        return request(null, start, raceDate);
    }

    private static PlanGenerationRequest request(String goalId, LocalDate start, LocalDate raceDate) {
        return new PlanGenerationRequest("CYCLING", "RACE", goalId, "Finish strong", "Gent-Wevelgem cyclo", raceDate,
                "200 km", "under 7h", start, 12, "INTERMEDIATE", 4, 6.0, 8.5,
                List.of("TUE", "THU", "SAT", "SUN"), 4, "SAT", 75, true, List.of("CLIMBING", "ENDURANCE"),
                "Sore knee on long climbs", "I like outdoor rides on Sunday", "fr");
    }
}
