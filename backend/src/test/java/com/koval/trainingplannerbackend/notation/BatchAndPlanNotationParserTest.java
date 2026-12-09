package com.koval.trainingplannerbackend.notation;

import com.koval.trainingplannerbackend.plan.notation.ParsedPlan;
import com.koval.trainingplannerbackend.plan.notation.PlanNotationParser;
import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.model.TrainingType;
import com.koval.trainingplannerbackend.training.notation.BatchNotationParser;
import com.koval.trainingplannerbackend.training.notation.NotationLineError;
import com.koval.trainingplannerbackend.training.notation.NotationThresholds;
import com.koval.trainingplannerbackend.training.notation.WorkoutDraft;
import org.junit.jupiter.api.Test;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class BatchAndPlanNotationParserTest {

    private static final NotationThresholds T = new NotationThresholds(250, 240, 100);

    // ── Batch ───────────────────────────────────────────────────────────────

    @Test
    void batch_readsEveryLine_skipsCommentsAndBlanks() {
        BatchNotationParser.Result r = BatchNotationParser.parse("""
                # my week
                RUN | Seuil 3x10 | THRESHOLD | 15min W - 3x(10min 95%) r2min - 10min C

                BIKE | Sweet spot | 10minW-2x(20min90%)r5min-10minC | desc: Classic SST
                SWIM | 400m W - 8x(50m DRILL) r15s - 200m C
                """, T);
        assertThat(r.errors()).isEmpty();
        assertThat(r.drafts()).extracting(WorkoutDraft::sport)
                .containsExactly(SportType.RUNNING, SportType.CYCLING, SportType.SWIMMING);
        assertThat(r.drafts().get(0).trainingType()).isEqualTo(TrainingType.THRESHOLD);
        assertThat(r.drafts().get(0).line()).isEqualTo(2);
        assertThat(r.drafts().get(1).description()).isEqualTo("Classic SST");
        assertThat(r.drafts().get(1).trainingType()).isEqualTo(TrainingType.MIXED);
        assertThat(r.drafts().get(2).title()).isEqualTo("Swim 1km");
    }

    @Test
    void batch_reportsAllLineErrors() {
        BatchNotationParser.Result r = BatchNotationParser.parse("""
                RUN | ok | 30min Z2
                Seuil | 3x(10min 95%)
                BIKE | Broken | 10min 85% banana
                """, T);
        assertThat(r.valid()).isFalse();
        assertThat(r.errors()).extracting(NotationLineError::line).containsExactly(2, 3);
        assertThat(r.errors().getFirst().message()).contains("sport");
    }

    @Test
    void batch_empty_isAnError() {
        assertThat(BatchNotationParser.parse("# nothing\n", T).valid()).isFalse();
    }

    // ── Plan ────────────────────────────────────────────────────────────────

    private static final String PLAN = """
            PLAN 8 sem FTP | BIKE | start 2027-01-04
            DESC Build FTP over 8 weeks

            @ss = Sweet spot | SWEET_SPOT | 10minW-2x(20min90%)r5min-10minC
            @z2 = Endurance | 90min Z2

            W1 Base 1 | tss 350
              MON rest
              TUE @ss
              THU 10minW-5x(3min110%)r3min-10minC
              SAT @z2 ; RUN | Brick run | 20min Z2 ; note: easy legs
            W2-W3 = W1
            W4 Récup
              TUE @z2
            """;

    @Test
    void plan_headerAliasesWeeksAndCopies() {
        ParsedPlan p = PlanNotationParser.parse(PLAN, T);
        assertThat(p.errors()).isEmpty();
        assertThat(p.title()).isEqualTo("8 sem FTP");
        assertThat(p.sport()).isEqualTo(SportType.CYCLING);
        assertThat(p.startDate()).isEqualTo(LocalDate.of(2027, 1, 4));
        assertThat(p.description()).isEqualTo("Build FTP over 8 weeks");
        assertThat(p.durationWeeks()).isEqualTo(4);
        // 2 aliases + 2 inline workouts (THU intervals, brick run), each once.
        assertThat(p.workouts()).hasSize(4);
        assertThat(p.workouts().get("#2").sport()).isEqualTo(SportType.RUNNING);

        ParsedPlan.Week w1 = p.weeks().getFirst();
        assertThat(w1.label()).isEqualTo("Base 1");
        assertThat(w1.targetTss()).isEqualTo(350);
        assertThat(w1.days()).extracting(ParsedPlan.Day::dayOfWeek)
                .containsExactly(DayOfWeek.TUESDAY, DayOfWeek.THURSDAY, DayOfWeek.SATURDAY);
        ParsedPlan.Day sat = w1.days().get(2);
        assertThat(sat.workoutKeys()).containsExactly("@z2", "#2");
        assertThat(sat.notes()).isEqualTo("easy legs");

        ParsedPlan.Week w3 = p.weeks().get(2);
        assertThat(w3.weekNumber()).isEqualTo(3);
        assertThat(w3.label()).isEqualTo("Base 1");
        assertThat(w3.days()).hasSize(3);
        assertThat(p.weeks().get(3).days()).hasSize(1);
    }

    @Test
    void plan_identicalInlineWorkouts_shareOneKey_andLibraryRefsAreCollected() {
        ParsedPlan p = PlanNotationParser.parse("""
                PLAN Run block | RUN
                W1-W2
                  LUN 45min Z2
                  MER 45min Z2 ; lib:"Long run"
                """, T);
        assertThat(p.errors()).isEmpty();
        assertThat(p.workouts()).hasSize(1);
        assertThat(p.libraryRefs()).containsKey("lib:long run");
        assertThat(p.weeks()).hasSize(2);
        assertThat(p.weeks().get(1).days().get(1).workoutKeys()).containsExactly("#1", "lib:long run");
    }

    @Test
    void plan_withoutSport_isInferredFromWorkouts() {
        ParsedPlan p = PlanNotationParser.parse("""
                PLAN Tri
                W1
                  MON SWIM | 2km Z2
                  TUE BIKE | 1h Z2
                """, T);
        assertThat(p.errors()).isEmpty();
        assertThat(p.sport()).isEqualTo(SportType.BRICK);
    }

    @Test
    void plan_reportsLineErrors() {
        ParsedPlan p = PlanNotationParser.parse("""
                PLAN Broken | BIKE
                TUE @ss
                W1
                  TUE @missing
                  WED 10min banana
                W3 = W9
                hello
                """, T);
        assertThat(p.valid()).isFalse();
        assertThat(p.errors()).extracting(NotationLineError::line).containsExactly(2, 4, 5, 6, 7);
    }

    @Test
    void plan_withoutHeaderOrWeeks_isInvalid() {
        ParsedPlan p = PlanNotationParser.parse("@a = BIKE | 1h Z2", T);
        assertThat(p.errors()).extracting(NotationLineError::message)
                .anyMatch(m -> m.contains("PLAN")).anyMatch(m -> m.contains("week"));
    }

    @Test
    void plan_weekBeyondLimit_isRejected() {
        List<NotationLineError> errors = PlanNotationParser.parse("PLAN X | BIKE\nW60\n  MON 1h Z2", T).errors();
        assertThat(errors).isNotEmpty();
    }

    @Test
    void plan_readsTheNonBreakingSpacesOfFrenchTypography() {
        String text = "PLAN Bloc\u00A0FTP | BIKE | start 2027-01-04\n"
                + "W1\u00A0Base\n"
                + "  MAR\u00A0V\u00E9lo | Tempo | 15min W - 2x(20min 86\u00A0%) r5min 65\u202F% - 10min C\n";
        ParsedPlan plan = PlanNotationParser.parse(text, T);
        assertThat(plan.errors()).isEmpty();
        assertThat(plan.weeks().getFirst().label()).isEqualTo("Base");
    }
}
