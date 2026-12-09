package com.koval.trainingplannerbackend.integration.garmin;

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

class GarminWorkoutMapperTest {

    private final GarminWorkoutMapper mapper = new GarminWorkoutMapper();

    @Test
    void map_usesGarminStepTypesAndFlatDurations() {
        Training training = cycling(
                leaf(BlockType.WARMUP, 600, 55),
                set(3, 120, null, leaf(BlockType.INTERVAL, 300, 105)),
                leaf(BlockType.COOLDOWN, 300, 50));

        List<Map<String, Object>> steps = steps(mapper.map(training));

        assertThat(steps).extracting(s -> s.get("type")).containsExactly(
                GarminWorkoutMapper.STEP, GarminWorkoutMapper.REPEAT_STEP, GarminWorkoutMapper.STEP);
        Map<String, Object> warmup = steps.get(0);
        assertThat(warmup).containsEntry("stepOrder", 1).containsEntry("intensity", "WARMUP")
                .containsEntry("durationType", "TIME").containsEntry("durationValue", 600)
                .doesNotContainKey("durationCondition");

        Map<String, Object> repeat = steps.get(1);
        assertThat(repeat).containsEntry("stepOrder", 2).containsEntry("repeatValue", 3)
                .containsEntry("repeatType", "REPEAT_UNTIL_STEPS_CMPLT");
        List<Map<String, Object>> children = steps(repeat);
        assertThat(children).extracting(s -> s.get("stepOrder")).containsExactly(3, 4);
        assertThat(children).extracting(s -> s.get("intensity")).containsExactly("INTERVAL", "REST");
        assertThat(children.get(1)).containsEntry("durationValue", 120).containsEntry("targetType", "OPEN");

        assertThat(steps.get(2)).containsEntry("stepOrder", 5).containsEntry("intensity", "COOLDOWN");
    }

    @Test
    void map_cyclingIntensityBecomesPowerPercentTarget() {
        Training training = cycling(leaf(BlockType.INTERVAL, 300, 105),
                ramp(600, 50, 80),
                set(2, 60, 60, leaf(BlockType.INTERVAL, 30, 150)));

        List<Map<String, Object>> steps = steps(mapper.map(training));

        assertThat(steps.get(0)).containsEntry("targetType", "POWER").containsEntry("targetValueType", "PERCENT")
                .containsEntry("targetValueLow", 102).containsEntry("targetValueHigh", 108);
        assertThat(steps.get(1)).containsEntry("targetValueLow", 50).containsEntry("targetValueHigh", 80)
                .containsEntry("intensity", "ACTIVE");
        Map<String, Object> activeRest = steps(steps.get(2)).get(1);
        assertThat(activeRest).containsEntry("intensity", "RECOVERY")
                .containsEntry("targetValueLow", 57).containsEntry("targetValueHigh", 63);
    }

    @Test
    void map_runningKeepsIntensityInDescriptionOnly() {
        RunningTraining training = new RunningTraining();
        training.setTitle("Run");
        training.setSportType(SportType.RUNNING);
        training.setBlocks(List.of(leaf(BlockType.STEADY, 1200, 80)));

        Map<String, Object> payload = mapper.map(training);
        Map<String, Object> step = steps(payload).get(0);

        assertThat(payload).containsEntry("sport", "RUNNING");
        assertThat(step).containsEntry("targetType", "OPEN").containsEntry("description", "Steady 80%")
                .doesNotContainKey("targetValueLow");
    }

    @Test
    void map_swimDistanceStepsAndPoolLength() {
        SwimmingTraining training = new SwimmingTraining();
        training.setTitle("Swim");
        training.setPoolLengthMeters(25);
        training.setBlocks(List.of(new WorkoutElement(null, null, null, null, BlockType.INTERVAL, null, 200,
                null, null, null, null, null, null, null, null, null, null, null, null)));

        Map<String, Object> payload = mapper.map(training);

        assertThat(payload).containsEntry("sport", "LAP_SWIMMING").containsEntry("poolLength", 25)
                .containsEntry("poolLengthUnit", "METER");
        assertThat(steps(payload).get(0)).containsEntry("durationType", "DISTANCE")
                .containsEntry("durationValue", 200).containsEntry("durationValueType", "METER");
    }

    private static WorkoutElement leaf(BlockType type, int seconds, Integer percent) {
        return new WorkoutElement(null, null, null, null, type, seconds, null,
                null, null, percent, null, null, null, null, null, null, null, null, null);
    }

    private static WorkoutElement ramp(int seconds, int start, int end) {
        return new WorkoutElement(null, null, null, null, BlockType.RAMP, seconds, null,
                null, null, null, start, end, null, null, null, null, null, null, null);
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
    private static List<Map<String, Object>> steps(Map<String, Object> parent) {
        return (List<Map<String, Object>>) parent.get("steps");
    }
}
