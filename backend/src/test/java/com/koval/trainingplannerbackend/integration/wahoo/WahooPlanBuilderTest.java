package com.koval.trainingplannerbackend.integration.wahoo;

import com.koval.trainingplannerbackend.training.model.BlockType;
import com.koval.trainingplannerbackend.training.model.CyclingTraining;
import com.koval.trainingplannerbackend.training.model.RunningTraining;
import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.model.SwimmingTraining;
import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.model.WorkoutElement;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class WahooPlanBuilderTest {

    private final WahooPlanBuilder builder = new WahooPlanBuilder();

    @Test
    void cycling_usesRelativeFtpTargetsAndHeader() {
        Training training = cycling(
                leaf(BlockType.WARMUP, 600, 55, null),
                leaf(BlockType.INTERVAL, 300, 100, 95),
                leaf(BlockType.COOLDOWN, 300, 50, null));

        Map<String, Object> plan = builder.build(training, "Threshold", 280, null);

        Map<String, Object> header = map(plan.get("header"));
        assertThat(header).containsEntry("name", "Threshold").containsEntry("version", "1.0.0")
                .containsEntry("workout_type_family", 0).containsEntry("workout_type_location", 1)
                .containsEntry("ftp", 280);
        List<Map<String, Object>> intervals = list(plan.get("intervals"));
        assertThat(intervals).hasSize(3);
        assertThat(intervals.get(0)).containsEntry("intensity_type", "wu")
                .containsEntry("exit_trigger_type", "time").containsEntry("exit_trigger_value", 600);
        List<Map<String, Object>> targets = list(intervals.get(1).get("targets"));
        // Power first: bike computers only use the first target.
        assertThat(targets.get(0)).containsEntry("type", "ftp").containsEntry("low", 0.97).containsEntry("high", 1.03);
        assertThat(targets.get(1)).containsEntry("type", "rpm").containsEntry("low", 90).containsEntry("high", 100);
        assertThat(intervals.get(2)).containsEntry("intensity_type", "cd");
    }

    @Test
    void set_becomesRepeatCountingRepeatsAfterTheFirst() {
        Training training = cycling(set(5, 120, null, leaf(BlockType.INTERVAL, 180, 110, null)));

        Map<String, Object> repeat = list(builder.build(training, "VO2", 250, null).get("intervals")).get(0);

        assertThat(repeat).containsEntry("exit_trigger_type", "repeat").containsEntry("exit_trigger_value", 4);
        List<Map<String, Object>> children = list(repeat.get("intervals"));
        assertThat(children).hasSize(2);
        assertThat(children.get(1)).containsEntry("intensity_type", "rest").doesNotContainKey("targets");
    }

    @Test
    void ramp_isSplitIntoClimbingSteps() {
        Training training = cycling(new WorkoutElement(null, null, null, null, BlockType.RAMP, 600, null,
                null, null, null, 50, 90, null, null, null, null, null, null, null));

        List<Map<String, Object>> steps = list(builder.build(training, "Ramp", 300, null).get("intervals"));

        assertThat(steps).hasSize(10);
        assertThat(steps.stream().mapToInt(s -> (Integer) s.get("exit_trigger_value")).sum()).isEqualTo(600);
        double first = (Double) list(steps.get(0).get("targets")).get(0).get("low");
        double last = (Double) list(steps.get(9).get("targets")).get(0).get("low");
        assertThat(first).isLessThan(last);
    }

    @Test
    void running_usesThresholdSpeedFromPace() {
        RunningTraining training = new RunningTraining();
        training.setTitle("Tempo");
        training.setSportType(SportType.RUNNING);
        training.setBlocks(List.of(new WorkoutElement(null, null, null, null, BlockType.INTERVAL, null, 1000,
                null, null, 95, null, null, null, null, null, null, null, null, null)));

        Map<String, Object> plan = builder.build(training, null, null, 250); // 4:10 /km

        assertThat(map(plan.get("header"))).containsEntry("workout_type_family", 1)
                .containsEntry("threshold_speed", 4.0);
        Map<String, Object> interval = list(plan.get("intervals")).get(0);
        assertThat(interval).containsEntry("exit_trigger_type", "distance").containsEntry("exit_trigger_value", 1000);
        assertThat(list(interval.get("targets")).get(0)).containsEntry("type", "threshold_speed");
    }

    @Test
    void missingFtp_keepsDurationsWithoutTargets() {
        Map<String, Object> plan = builder.build(cycling(leaf(BlockType.INTERVAL, 300, 100, null)), "x", null, null);

        assertThat(map(plan.get("header"))).doesNotContainKey("ftp");
        assertThat(list(plan.get("intervals")).get(0)).doesNotContainKey("targets");
    }

    @Test
    void onlyBikingAndRunningAreSupported() {
        SwimmingTraining swim = new SwimmingTraining();
        swim.setSportType(SportType.SWIMMING);
        assertThat(WahooPlanBuilder.supports(swim)).isFalse();
        assertThat(WahooPlanBuilder.supports(cycling())).isTrue();
        assertThat(WahooPlanBuilder.supports(null)).isFalse();
    }

    private static WorkoutElement leaf(BlockType type, int seconds, Integer percent, Integer cadence) {
        return new WorkoutElement(null, null, null, null, type, seconds, null,
                null, null, percent, null, null, cadence, null, null, null, null, null, null);
    }

    private static WorkoutElement set(int reps, Integer restSeconds, Integer restIntensity, WorkoutElement... children) {
        return new WorkoutElement(reps, List.of(children), restSeconds, restIntensity,
                null, null, null, null, null, null, null, null, null, null, null, null, null, null, null);
    }

    private static Training cycling(WorkoutElement... blocks) {
        CyclingTraining training = new CyclingTraining();
        training.setTitle("Ride");
        training.setSportType(SportType.CYCLING);
        training.setBlocks(List.of(blocks));
        return training;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> map(Object value) {
        return (Map<String, Object>) value;
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> list(Object value) {
        return (List<Map<String, Object>>) value;
    }
}
