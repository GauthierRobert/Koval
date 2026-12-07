package com.koval.trainingplannerbackend.training;

import com.koval.trainingplannerbackend.training.model.CyclingTraining;
import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.model.WorkoutElement;
import com.koval.trainingplannerbackend.training.notation.NotationThresholds;
import com.koval.trainingplannerbackend.training.notation.WorkoutNotationParser;
import com.koval.trainingplannerbackend.training.zone.Zone;
import com.koval.trainingplannerbackend.training.zone.ZoneReferenceType;
import com.koval.trainingplannerbackend.training.zone.ZoneSystem;
import com.koval.trainingplannerbackend.training.zone.ZoneSystemService;
import com.koval.trainingplannerbackend.training.zone.ZoneUtils;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class WorkoutBlockStandardizerTest {

    private final ZoneSystemService zoneSystemService = mock(ZoneSystemService.class);
    private final WorkoutBlockStandardizer standardizer = new WorkoutBlockStandardizer(zoneSystemService);

    private static WorkoutElement resolve(String notation, SportType sport, ZoneSystem zs) {
        List<WorkoutElement> blocks = WorkoutNotationParser.parse(notation, NotationThresholds.NONE, sport);
        return new WorkoutBlockStandardizer(mock(ZoneSystemService.class)).standardize(blocks, zs).getFirst();
    }

    @Test
    void zoneTarget_usesTheZoneTarget_notTheMiddleOfItsRange() {
        ZoneSystem bike = ZoneUtils.getDefaultZoneSystem(SportType.CYCLING);
        ZoneSystem run = ZoneUtils.getDefaultZoneSystem(SportType.RUNNING);

        assertThat(resolve("60min Z1", SportType.CYCLING, bike).intensityTarget()).isEqualTo(50);
        assertThat(resolve("60min Z2", SportType.CYCLING, bike).intensityTarget()).isEqualTo(65);
        assertThat(resolve("10s Z7", SportType.CYCLING, bike).intensityTarget()).isEqualTo(175);
        assertThat(resolve("40min Z1", SportType.RUNNING, run).intensityTarget()).isEqualTo(70);
        assertThat(resolve("5min Z5", SportType.RUNNING, run).intensityTarget()).isEqualTo(110);
    }

    @Test
    void resolveZoneSystem_ignoresAnAttachedHeartRateSystem() {
        ZoneSystem hr = new ZoneSystem();
        hr.setId("hr");
        hr.setSportType(SportType.CYCLING);
        hr.setReferenceType(ZoneReferenceType.THRESHOLD_HR);
        hr.setZones(List.of(new Zone("Z2", 81, 89, "Aerobic")));
        when(zoneSystemService.getZoneSystem("hr")).thenReturn(hr);
        when(zoneSystemService.getDefaultZoneSystem("coach", SportType.CYCLING)).thenReturn(Optional.empty());
        Training t = new CyclingTraining();
        t.setZoneSystemId("hr");
        t.setCreatedBy("coach");

        assertThat(standardizer.resolveZoneSystem(t, "coach").getReferenceType()).isEqualTo(ZoneReferenceType.FTP);
    }
}
