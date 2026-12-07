package com.koval.trainingplannerbackend.training.zone;

import com.koval.trainingplannerbackend.training.model.SportType;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class ZoneUtilsTest {

    private static final List<Zone> CYCLING = ZoneUtils.getDefaultZoneSystem(SportType.CYCLING).getZones();
    private static final List<Zone> RUNNING = ZoneUtils.getDefaultZoneSystem(SportType.RUNNING).getZones();
    private static final List<Zone> SWIMMING = ZoneUtils.getDefaultZoneSystem(SportType.SWIMMING).getZones();

    @Test
    void runningHasFiveZonesWithAnOpenTop() {
        assertThat(RUNNING).extracting(Zone::label).containsExactly("Z1", "Z2", "Z3", "Z4", "Z5");
        assertThat(RUNNING.getLast().high()).isGreaterThanOrEqualTo(ZoneUtils.OPEN_TOP);
        assertThat(RUNNING.get(ZoneUtils.zoneIndex(140, RUNNING)).label()).isEqualTo("Z5");
    }

    @Test
    void zoneIndex_isTheLastZoneWhoseLowIsReached() {
        assertThat(CYCLING.get(ZoneUtils.zoneIndex(90, CYCLING)).label()).isEqualTo("Z3");
        assertThat(CYCLING.get(ZoneUtils.zoneIndex(90.5, CYCLING)).label()).isEqualTo("Z3");
        assertThat(CYCLING.get(ZoneUtils.zoneIndex(91, CYCLING)).label()).isEqualTo("Z4");
        assertThat(CYCLING.get(ZoneUtils.zoneIndex(500, CYCLING)).label()).isEqualTo("Z7");
        assertThat(ZoneUtils.zoneIndex(50, SWIMMING)).as("below swim Z1").isZero();
        assertThat(ZoneUtils.zoneIndex(50, List.of())).isEqualTo(-1);
    }

    @Test
    void everyPowerPaceZoneHasATargetInsideItsBounds() {
        for (SportType sport : List.of(SportType.CYCLING, SportType.RUNNING, SportType.SWIMMING)) {
            for (Zone z : ZoneUtils.getDefaultZoneSystem(sport).getZones()) {
                assertThat(z.target()).as(sport + " " + z.label()).isNotNull().isBetween(z.low(), z.high());
                assertThat(z.targetPercent()).isEqualTo(z.target());
            }
        }
    }

    @Test
    void targetPercent_withoutTarget_avoidsTheMiddleOfAZeroBasedOrOpenZone() {
        assertThat(new Zone("Z1", 0, 55, null).targetPercent()).isEqualTo(50);
        assertThat(new Zone("Z7", 151, 300, null).targetPercent()).isEqualTo(161);
        assertThat(new Zone("Z3", 76, 90, null).targetPercent()).isEqualTo(83);
    }

    @Test
    void swimWarmupAndCooldown_stayInsideSwimZones() {
        assertThat(ZoneUtils.warmupPercent(SportType.SWIMMING)).isGreaterThanOrEqualTo(SWIMMING.getFirst().low());
        assertThat(ZoneUtils.cooldownPercent(SportType.SWIMMING)).isGreaterThanOrEqualTo(SWIMMING.getFirst().low());
    }
}
