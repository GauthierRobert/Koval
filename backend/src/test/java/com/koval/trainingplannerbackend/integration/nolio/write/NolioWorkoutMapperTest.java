package com.koval.trainingplannerbackend.integration.nolio.write;

import com.koval.trainingplannerbackend.training.model.BlockType;
import com.koval.trainingplannerbackend.training.model.CyclingTraining;
import com.koval.trainingplannerbackend.training.model.RunningTraining;
import com.koval.trainingplannerbackend.training.model.SwimmingTraining;
import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.model.WorkoutElement;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Payloads follow the API v2 workout format (migration guide section 8). */
class NolioWorkoutMapperTest {

    private static final String SPORT = "spt_road";
    private static final NolioWorkoutMapper.Athlete FTP_250 = new NolioWorkoutMapper.Athlete(250, 300, 100);
    private static final NolioWorkoutMapper.Athlete NO_REFS = new NolioWorkoutMapper.Athlete(null, null, null);

    private final NolioWorkoutMapper mapper = new NolioWorkoutMapper();

    // ── Helpers ──────────────────────────────────────────────────────────────

    private static WorkoutElement block(BlockType type, Integer durationSeconds, Integer intensity, String label) {
        return new WorkoutElement(null, null, null, null,
                type, durationSeconds, null, label, null,
                intensity, null, null, null, null, null,
                null, null, null, null);
    }

    private static WorkoutElement withCadence(int durationSeconds, int intensity, int cadence) {
        return new WorkoutElement(null, null, null, null,
                BlockType.INTERVAL, durationSeconds, null, null, null,
                intensity, null, null, cadence, null, null,
                null, null, null, null);
    }

    private static WorkoutElement ramp(int durationSeconds, int start, int end) {
        return new WorkoutElement(null, null, null, null, BlockType.RAMP, durationSeconds, null,
                null, null, null, start, end, null, null, null, null, null, null, null);
    }

    private static WorkoutElement set(int reps, List<WorkoutElement> children, Integer restDur, Integer restIntensity) {
        return new WorkoutElement(reps, children, restDur, restIntensity,
                null, null, null, null, null, null, null, null, null, null, null,
                null, null, null, null);
    }

    private static <T extends Training> T training(T training, List<WorkoutElement> blocks) {
        training.setTitle("Sweet Spot");
        training.setCreatedAt(LocalDateTime.of(2026, 6, 10, 8, 30));
        training.setEstimatedDurationSeconds(3600);
        training.setEstimatedDistance(40_000);
        training.setBlocks(blocks);
        return training;
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> workout(Map<String, Object> payload) {
        return (List<Map<String, Object>>) payload.get("workout");
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> firstTarget(Map<String, Object> step) {
        return ((List<Map<String, Object>>) step.get("targets")).getFirst();
    }

    // ── Top-level payload ────────────────────────────────────────────────────

    @Test
    void toPayload_carriesSportNameDateAndQuantities() {
        Map<String, Object> payload = mapper.toPayload(training(new CyclingTraining(), null), SPORT, FTP_250);

        assertEquals(SPORT, payload.get("sport"));
        assertEquals("Sweet Spot", payload.get("name"));
        assertEquals("2026-06-10", payload.get("date_start"));
        assertEquals(Map.of("value", 3600, "unit", "s"), payload.get("duration"));
        assertEquals(Map.of("value", 40_000, "unit", "m"), payload.get("distance"));
        assertFalse(payload.containsKey("id_partner"));
        assertFalse(payload.containsKey("sport_id"));
        assertTrue(payload.containsKey("workout"));
        assertNull(payload.get("workout"), "no blocks → null clears the workout on update");
    }

    // ── Steps and targets ────────────────────────────────────────────────────

    @Test
    void cyclingWithFtp_emitsRawWatts() {
        var payload = mapper.toPayload(training(new CyclingTraining(),
                List.of(block(BlockType.STEADY, 600, 90, "SS"))), SPORT, FTP_250);

        Map<String, Object> step = workout(payload).getFirst();
        assertEquals("step", step.get("kind"));
        assertEquals("work", step.get("intensity"));
        assertEquals(Map.of("value", 600, "unit", "s"), step.get("duration"));
        assertEquals(Map.of("type", "raw", "value", 225, "unit", "W"), firstTarget(step));
    }

    @Test
    void cyclingWithoutFtp_emitsMetricPercentOfFtp() {
        var payload = mapper.toPayload(training(new CyclingTraining(),
                List.of(block(BlockType.STEADY, 600, 90, null))), SPORT, NO_REFS);

        assertEquals(Map.of("type", "metric", "metric", "FTP", "percent", 90), firstTarget(workout(payload).getFirst()));
    }

    @Test
    void ramp_emitsRangeAndDirection() {
        var payload = mapper.toPayload(training(new CyclingTraining(),
                List.of(ramp(300, 80, 60))), SPORT, FTP_250);

        Map<String, Object> step = workout(payload).getFirst();
        assertEquals("ramp_down", step.get("intensity"));
        assertEquals(Map.of("type", "raw", "value", 150, "value_max", 200, "unit", "W"), firstTarget(step));
    }

    @Test
    void runningWithThresholdPace_emitsPaceStrings() {
        // threshold 5:00 /km: 100% = 5:00, 80% = 6:15
        var payload = mapper.toPayload(training(new RunningTraining(),
                List.of(block(BlockType.STEADY, 600, 80, null), block(BlockType.INTERVAL, 120, 100, null))), "spt_run", FTP_250);

        assertEquals(Map.of("type", "raw", "value", "6:15", "unit", "/km"), firstTarget(workout(payload).get(0)));
        assertEquals(Map.of("type", "raw", "value", "5:00", "unit", "/km"), firstTarget(workout(payload).get(1)));
    }

    @Test
    void swimmingWithCss_emitsPer100mPace() {
        var payload = mapper.toPayload(training(new SwimmingTraining(),
                List.of(block(BlockType.INTERVAL, 90, 100, null))), "spt_swim", FTP_250);

        assertEquals(Map.of("type", "raw", "value", "1:40", "unit", "/100m"), firstTarget(workout(payload).getFirst()));
    }

    @Test
    void runningWithoutReference_keepsPercentInComment() {
        var payload = mapper.toPayload(training(new RunningTraining(),
                List.of(block(BlockType.STEADY, 600, 85, "Tempo"))), "spt_run", NO_REFS);

        Map<String, Object> step = workout(payload).getFirst();
        assertEquals(Map.of("type", "no_target"), firstTarget(step));
        assertTrue(((String) step.get("comment")).contains("85% of threshold"));
        assertTrue(((String) step.get("comment")).startsWith("Tempo"));
    }

    @Test
    void stepWithoutIntensity_hasExplicitNoTarget() {
        var payload = mapper.toPayload(training(new CyclingTraining(),
                List.of(block(BlockType.WARMUP, 600, null, null))), SPORT, FTP_250);

        Map<String, Object> step = workout(payload).getFirst();
        assertEquals("warmup", step.get("intensity"));
        assertEquals(List.of(Map.of("type", "no_target")), step.get("targets"));
    }

    @Test
    void cadence_isSecondTarget() {
        var payload = mapper.toPayload(training(new CyclingTraining(),
                List.of(withCadence(60, 120, 100))), SPORT, FTP_250);

        @SuppressWarnings("unchecked")
        var targets = (List<Map<String, Object>>) workout(payload).getFirst().get("targets");
        assertEquals(2, targets.size());
        assertEquals(Map.of("type", "raw", "value", 100, "unit", "rpm"), targets.get(1));
    }

    @Test
    void freeBlock_isLapAdvanceFreeride() {
        var payload = mapper.toPayload(training(new CyclingTraining(),
                List.of(block(BlockType.FREE, 600, null, null))), SPORT, FTP_250);

        Map<String, Object> step = workout(payload).getFirst();
        assertEquals("freeride", step.get("intensity"));
        assertEquals(true, step.get("lap_advance"));
    }

    // ── Repeats ──────────────────────────────────────────────────────────────

    @Test
    void set_becomesRepeatWithTrailingRest() {
        var payload = mapper.toPayload(training(new CyclingTraining(), List.of(
                set(4, List.of(block(BlockType.INTERVAL, 300, 105, null)), 180, null))), SPORT, FTP_250);

        Map<String, Object> repeat = workout(payload).getFirst();
        assertEquals("repeat", repeat.get("kind"));
        assertEquals(4, repeat.get("times"));
        @SuppressWarnings("unchecked")
        var steps = (List<Map<String, Object>>) repeat.get("steps");
        assertEquals(2, steps.size());
        assertEquals("rest", steps.get(1).get("intensity"));
        assertEquals(Map.of("value", 180, "unit", "s"), steps.get(1).get("duration"));
        assertEquals(Map.of("type", "no_target"), firstTarget(steps.get(1)));
    }

    @Test
    void activeRest_hasTarget() {
        var payload = mapper.toPayload(training(new CyclingTraining(), List.of(
                set(2, List.of(block(BlockType.INTERVAL, 60, 120, null)), 60, 50))), SPORT, FTP_250);

        @SuppressWarnings("unchecked")
        var steps = (List<Map<String, Object>>) workout(payload).getFirst().get("steps");
        assertEquals(Map.of("type", "raw", "value", 125, "unit", "W"), firstTarget(steps.get(1)));
    }

    @Test
    void repeatsDeeperThanThreeLevels_areUnrolled() {
        WorkoutElement leaf = block(BlockType.INTERVAL, 30, 120, null);
        WorkoutElement level4 = set(2, List.of(leaf), null, null);
        WorkoutElement nested = set(2, List.of(set(2, List.of(set(2, List.of(level4), null, null)), null, null)), null, null);

        var payload = mapper.toPayload(training(new CyclingTraining(), List.of(nested)), SPORT, FTP_250);

        @SuppressWarnings("unchecked")
        var l2 = (List<Map<String, Object>>) workout(payload).getFirst().get("steps");
        @SuppressWarnings("unchecked")
        var l3 = (List<Map<String, Object>>) l2.getFirst().get("steps");
        @SuppressWarnings("unchecked")
        var l3Steps = (List<Map<String, Object>>) l3.getFirst().get("steps");
        assertEquals(2, l3Steps.size(), "4th level set unrolled into its 2 repetitions");
        assertEquals("step", l3Steps.getFirst().get("kind"));
    }
}
