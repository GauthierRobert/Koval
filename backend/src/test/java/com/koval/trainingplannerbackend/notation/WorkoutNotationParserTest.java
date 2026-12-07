package com.koval.trainingplannerbackend.notation;

import com.koval.trainingplannerbackend.training.model.BlockType;
import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.model.StrokeType;
import com.koval.trainingplannerbackend.training.model.SwimEquipment;
import com.koval.trainingplannerbackend.training.model.TransitionType;
import com.koval.trainingplannerbackend.training.model.WorkoutElement;
import com.koval.trainingplannerbackend.training.notation.NotationThresholds;
import com.koval.trainingplannerbackend.training.notation.WorkoutNotationException;
import com.koval.trainingplannerbackend.training.notation.WorkoutNotationParser;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class WorkoutNotationParserTest {

    /** FTP 250 W, threshold pace 4:00/km, CSS 1:40/100m. */
    private static final NotationThresholds T = new NotationThresholds(250, 240, 100);

    private static List<WorkoutElement> parse(String notation) {
        return WorkoutNotationParser.parse(notation, T);
    }

    private static WorkoutElement one(String notation) {
        List<WorkoutElement> blocks = parse(notation);
        assertThat(blocks).hasSize(1);
        return blocks.getFirst();
    }

    // ── Legacy syntax (kept compatible with the former TS parser) ────────────

    @Test
    void steady_compactForm_isSteadyAtPercent() {
        WorkoutElement b = one("10min85%");
        assertThat(b.type()).isEqualTo(BlockType.STEADY);
        assertThat(b.durationSeconds()).isEqualTo(600);
        assertThat(b.intensityTarget()).isEqualTo(85);
        assertThat(b.label()).isEqualTo("Steady 85%");
    }

    @Test
    void ramp_warmupCooldownPauseFree_cadence() {
        List<WorkoutElement> b = parse("10min60>90% - 15minW60% - 10minC55% - 5minP - 1hF - 10min85%@90");
        assertThat(b).extracting(WorkoutElement::type).containsExactly(
                BlockType.RAMP, BlockType.WARMUP, BlockType.COOLDOWN, BlockType.PAUSE, BlockType.FREE, BlockType.STEADY);
        assertThat(b.get(0).intensityStart()).isEqualTo(60);
        assertThat(b.get(0).intensityEnd()).isEqualTo(90);
        assertThat(b.get(1).intensityTarget()).isEqualTo(60);
        assertThat(b.get(4).durationSeconds()).isEqualTo(3600);
        assertThat(b.get(5).cadenceTarget()).isEqualTo(90);
    }

    @ParameterizedTest
    @ValueSource(strings = {"3*(3min105%-2minP)", "3x(3min105%,2minP)", "3×(3min 105% + 2min P)", "3x[3min 105% 2min P]"})
    void repeat_allAliases_keepASet(String notation) {
        WorkoutElement set = one(notation);
        assertThat(set.repetitions()).isEqualTo(3);
        assertThat(set.elements()).extracting(WorkoutElement::type)
                .containsExactly(BlockType.INTERVAL, BlockType.PAUSE);
    }

    @Test
    void separators_optionalBetweenSegments_andNewlines() {
        assertThat(parse("10min W\n5x(1min 120% 1min 50%)\n10min C")).hasSize(3);
    }

    @Test
    void distance_units() {
        List<WorkoutElement> b = parse("2km 80% - 400m 95% - 1.5km Z2");
        assertThat(b).extracting(WorkoutElement::distanceMeters).containsExactly(2000, 400, 1500);
    }

    // ── New capabilities ────────────────────────────────────────────────────

    @Test
    void setRest_passiveAndActive() {
        List<WorkoutElement> b = parse("3x(10min 95%) r3min - 4x(5min 110%) r2min 60%");
        assertThat(b.get(0).restDurationSeconds()).isEqualTo(180);
        assertThat(b.get(0).restIntensity()).isNull();
        assertThat(b.get(1).restDurationSeconds()).isEqualTo(120);
        assertThat(b.get(1).restIntensity()).isEqualTo(60);
    }

    @Test
    void singleBlockRepeat_withoutParentheses() {
        WorkoutElement set = one("8x400m 95% r1min");
        assertThat(set.repetitions()).isEqualTo(8);
        assertThat(set.elements().getFirst().distanceMeters()).isEqualTo(400);
        assertThat(set.restDurationSeconds()).isEqualTo(60);
    }

    @Test
    void nestedRepeats() {
        WorkoutElement outer = one("2x(3x(30s 150% 30s 50%) r1min - 5min 60%)");
        assertThat(outer.elements().getFirst().repetitions()).isEqualTo(3);
        assertThat(outer.elements().getFirst().restDurationSeconds()).isEqualTo(60);
    }

    @Test
    void zones_onSteadyWarmupAndInSet() {
        List<WorkoutElement> b = parse("15min W Z1 - 60minZ2 - 3x(8min Z4)");
        assertThat(b.get(0).type()).isEqualTo(BlockType.WARMUP);
        assertThat(b.get(0).zoneTarget()).isEqualTo("Z1");
        assertThat(b.get(1).zoneTarget()).isEqualTo("Z2");
        assertThat(b.get(1).intensityTarget()).isNull();
        assertThat(b.get(2).elements().getFirst().type()).isEqualTo(BlockType.INTERVAL);
        assertThat(b.get(2).elements().getFirst().zoneTarget()).isEqualTo("Z4");
    }

    @Test
    void watts_areConvertedWithFtp() {
        List<WorkoutElement> b = parse("20min 250W - 10min 200>275W");
        assertThat(b.get(0).intensityTarget()).isEqualTo(100);
        assertThat(b.get(1).intensityStart()).isEqualTo(80);
        assertThat(b.get(1).intensityEnd()).isEqualTo(110);
    }

    @Test
    void runPace_isConvertedAsSpeedRatio() {
        // threshold 4:00/km: 4:48/km = 83 % speed, 3:45/km = 107 %
        List<WorkoutElement> b = parse("20min 4:48/km - 5x(1km 3:45/km) - 10min 5:00>4:30/km");
        assertThat(b.get(0).intensityTarget()).isEqualTo(83);
        assertThat(b.get(1).elements().getFirst().intensityTarget()).isEqualTo(107);
        assertThat(b.get(2).type()).isEqualTo(BlockType.RAMP);
        assertThat(b.get(2).intensityStart()).isEqualTo(80);
        assertThat(b.get(2).intensityEnd()).isEqualTo(89);
    }

    @Test
    void swim_strokeEquipmentSendOffAndPace() {
        WorkoutElement set = one("10x(100m FR 1:40/100m +paddles +buoy /2:00)");
        WorkoutElement b = set.elements().getFirst();
        assertThat(b.strokeType()).isEqualTo(StrokeType.FREESTYLE);
        assertThat(b.intensityTarget()).isEqualTo(100);
        assertThat(b.equipment()).isEqualTo(Set.of(SwimEquipment.PADDLES, SwimEquipment.PULL_BUOY));
        assertThat(b.sendOffSeconds()).isEqualTo(120);
    }

    @Test
    void swim_drillWithoutTarget_isFreeWithStroke() {
        WorkoutElement set = one("8x(50m DRILL +fins /70s) r15s");
        WorkoutElement b = set.elements().getFirst();
        assertThat(b.type()).isEqualTo(BlockType.FREE);
        assertThat(b.strokeType()).isEqualTo(StrokeType.DRILL);
        assertThat(b.sendOffSeconds()).isEqualTo(70);
        assertThat(set.restDurationSeconds()).isEqualTo(15);
    }

    @Test
    void brick_transitions() {
        List<WorkoutElement> b = parse("60min Z2 - 2min T2 - 20min 85% - T1");
        assertThat(b.get(1).type()).isEqualTo(BlockType.TRANSITION);
        assertThat(b.get(1).transitionType()).isEqualTo(TransitionType.T2);
        assertThat(b.get(1).durationSeconds()).isEqualTo(120);
        assertThat(b.get(3).transitionType()).isEqualTo(TransitionType.T1);
        assertThat(b.get(3).durationSeconds()).isEqualTo(60);
    }

    @Test
    void labelAndDescription() {
        WorkoutElement b = one("20min 95% \"Seuil\" {Stay seated, smooth cadence}");
        assertThat(b.label()).isEqualTo("Seuil");
        assertThat(b.description()).isEqualTo("Stay seated, smooth cadence");
    }

    // ── Errors ──────────────────────────────────────────────────────────────

    @Test
    void absoluteTargets_withoutThreshold_explainWhatToSet() {
        assertThatThrownBy(() -> WorkoutNotationParser.parse("20min 4:30/km", NotationThresholds.NONE))
                .isInstanceOf(WorkoutNotationException.class).hasMessageContaining("threshold pace");
        assertThatThrownBy(() -> WorkoutNotationParser.parse("20min 250W", NotationThresholds.NONE))
                .hasMessageContaining("FTP");
        assertThatThrownBy(() -> WorkoutNotationParser.parse("100m 1:40/100m", NotationThresholds.NONE))
                .hasMessageContaining("CSS");
    }

    @Test
    void errors_carryPosition() {
        assertThatThrownBy(() -> parse("10min 85% - 5parsecs 90%"))
                .isInstanceOf(WorkoutNotationException.class)
                .hasMessageContaining("Unknown unit 'parsecs'")
                .satisfies(e -> assertThat(((WorkoutNotationException) e).position()).isEqualTo(13));
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "   ", "abc", "5x(", "3x()", "10min 85% banana", "10min HR150", "10min 4:30", "0min 50%",
            "10min 4:75/km", "\"unclosed"})
    void invalidNotation_throws(String notation) {
        assertThatThrownBy(() -> parse(notation)).isInstanceOf(WorkoutNotationException.class);
    }

    @Test
    void warmupAndCooldownWithoutTarget_useTheSportDefaults() {
        assertThat(WorkoutNotationParser.parse("10min W - 10min C", T, SportType.CYCLING))
                .extracting(WorkoutElement::intensityTarget).containsExactly(55, 50);
        assertThat(WorkoutNotationParser.parse("10min W - 10min C", T, SportType.RUNNING))
                .extracting(WorkoutElement::intensityTarget).containsExactly(70, 68);
        // Never below swim Z1 (80% of CSS speed)
        assertThat(WorkoutNotationParser.parse("400m W - 200m C", T, SportType.SWIMMING))
                .extracting(WorkoutElement::intensityTarget).containsExactly(84, 82);
        assertThat(parse("10min W - 10min C"))
                .extracting(WorkoutElement::intensityTarget).containsExactly(55, 50);
    }
}
