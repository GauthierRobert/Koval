package com.koval.trainingplannerbackend.integration.nolio.webhook;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.training.model.BlockType;
import com.koval.trainingplannerbackend.training.model.CyclingTraining;
import com.koval.trainingplannerbackend.training.model.RunningTraining;
import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.model.WorkoutElement;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Inputs follow the API v2 planned-training shape (migration guide section 8.4). */
class NolioPlannedTrainingImportMapperTest {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final NolioPlannedTrainingImportMapper.References FTP_250 =
            new NolioPlannedTrainingImportMapper.References(250, 300, 100);
    private static final NolioPlannedTrainingImportMapper.References NO_REFS =
            new NolioPlannedTrainingImportMapper.References(null, null, null);

    private final NolioPlannedTrainingImportMapper mapper = new NolioPlannedTrainingImportMapper(null);

    private static JsonNode json(String raw) throws Exception {
        return JSON.readTree(raw.replace('\'', '"'));
    }

    @Test
    void guideExample_mapsStructureAndPercents() throws Exception {
        JsonNode planned = json("""
                {'id': 'ptrn_1', 'date_start': '2026-10-12', 'name': '3x3min threshold', 'sport': 'spt_x',
                 'duration': {'value': 3600, 'unit': 's'}, 'distance': {'value': 30, 'unit': 'km'},
                 'workout': [
                  {'kind': 'step', 'intensity': 'warmup', 'duration': {'value': 600, 'unit': 's'},
                   'targets': [{'type': 'raw', 'value': 200, 'value_max': 250, 'unit': 'W'}], 'lap_advance': true},
                  {'kind': 'repeat', 'times': 3, 'steps': [
                    {'kind': 'step', 'intensity': 'work', 'duration': {'value': 180, 'unit': 's'},
                     'targets': [{'type': 'raw', 'value': 300, 'value_max': 350, 'unit': 'W'}]},
                    {'kind': 'step', 'intensity': 'rest', 'duration': {'value': 180, 'unit': 's'},
                     'targets': [{'type': 'no_target'}]}]},
                  {'kind': 'step', 'intensity': 'cooldown', 'distance': {'value': 5000, 'unit': 'm'},
                   'targets': [{'type': 'raw', 'value': 100, 'value_max': 150, 'unit': 'bpm'}]}]}
                """);

        Training training = mapper.map(planned, SportType.CYCLING, FTP_250);

        assertInstanceOf(CyclingTraining.class, training);
        assertEquals("3x3min threshold", training.getTitle());
        assertEquals(3600, training.getEstimatedDurationSeconds());
        assertEquals(30_000, training.getEstimatedDistance());

        List<WorkoutElement> blocks = training.getBlocks();
        assertEquals(3, blocks.size());
        assertEquals(BlockType.WARMUP, blocks.get(0).type());
        assertEquals(90, blocks.get(0).intensityTarget()); // 200-250 W of 250 → 80-100 % → 90

        WorkoutElement repeat = blocks.get(1);
        assertEquals(3, repeat.repetitions());
        assertEquals(130, repeat.elements().get(0).intensityTarget());
        assertEquals(BlockType.PAUSE, repeat.elements().get(1).type());
        assertNull(repeat.elements().get(1).intensityTarget());

        WorkoutElement cooldown = blocks.get(2);
        assertEquals(5000, cooldown.distanceMeters());
        assertNull(cooldown.durationSeconds());
        assertNull(cooldown.intensityTarget());
        assertTrue(cooldown.description().contains("100–150 bpm"));
    }

    @Test
    void metricPercentOfFtp_isKeptAsPercent() throws Exception {
        JsonNode planned = json("""
                {'name': 'SS', 'workout': [{'kind': 'step', 'intensity': 'work', 'duration': {'value': 20, 'unit': 'min'},
                  'targets': [{'type': 'metric', 'metric': 'FTP', 'percent': 88, 'percent_max': 94}]}]}
                """);

        WorkoutElement step = mapper.map(planned, SportType.CYCLING, NO_REFS).getBlocks().getFirst();

        assertEquals(91, step.intensityTarget());
        assertEquals(1200, step.durationSeconds());
    }

    @Test
    void runningPace_convertsWithThresholdPace() throws Exception {
        JsonNode planned = json("""
                {'name': 'Tempo', 'workout': [{'kind': 'step', 'intensity': 'work', 'duration': {'value': 600, 'unit': 's'},
                  'targets': [{'type': 'raw', 'value': '5:00', 'unit': '/km'}]}]}
                """);

        Training training = mapper.map(planned, SportType.RUNNING, FTP_250);

        assertInstanceOf(RunningTraining.class, training);
        assertEquals(100, training.getBlocks().getFirst().intensityTarget());
    }

    @Test
    void rampDown_keepsDirection() throws Exception {
        JsonNode planned = json("""
                {'name': 'R', 'workout': [{'kind': 'step', 'intensity': 'ramp_down', 'duration': {'value': 300, 'unit': 's'},
                  'targets': [{'type': 'raw', 'value': 150, 'value_max': 200, 'unit': 'W'}]}]}
                """);

        WorkoutElement ramp = mapper.map(planned, SportType.CYCLING, FTP_250).getBlocks().getFirst();

        assertEquals(BlockType.RAMP, ramp.type());
        assertEquals(80, ramp.intensityStart());
        assertEquals(60, ramp.intensityEnd());
    }

    @Test
    void cadenceSecondTarget_isMappedToCadence() throws Exception {
        JsonNode planned = json("""
                {'name': 'C', 'workout': [{'kind': 'step', 'intensity': 'work', 'duration': {'value': 60, 'unit': 's'},
                  'targets': [{'type': 'raw', 'value': 300, 'unit': 'W'}, {'type': 'raw', 'value': 95, 'unit': 'rpm'}]}]}
                """);

        WorkoutElement step = mapper.map(planned, SportType.CYCLING, FTP_250).getBlocks().getFirst();

        assertEquals(120, step.intensityTarget());
        assertEquals(95, step.cadenceTarget());
    }

    @Test
    void strengthNodes_areSkipped_andUnsupportedSportReturnsNull() throws Exception {
        JsonNode planned = json("""
                {'name': 'Mixed', 'workout': [{'kind': 'exercise', 'exercise': 'exf_1'},
                  {'kind': 'step', 'intensity': 'work', 'duration': {'value': 60, 'unit': 's'}, 'targets': [{'type': 'rpe', 'rpe': 7}]}]}
                """);

        Training training = mapper.map(planned, SportType.CYCLING, NO_REFS);
        assertEquals(1, training.getBlocks().size());
        assertEquals("RPE 7", training.getBlocks().getFirst().description());

        assertNull(mapper.map(planned, null, NO_REFS));
    }
}
