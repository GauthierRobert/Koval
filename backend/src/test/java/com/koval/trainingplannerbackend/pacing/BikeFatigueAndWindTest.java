package com.koval.trainingplannerbackend.pacing;

import com.koval.trainingplannerbackend.pacing.dto.AthleteProfile;
import com.koval.trainingplannerbackend.pacing.dto.PacingSegment;
import com.koval.trainingplannerbackend.pacing.gpx.CourseSegment;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class BikeFatigueAndWindTest {

    private final BikePacingService service = new BikePacingService(new BikeSpeedService());

    private static List<CourseSegment> flatCourse(double totalMeters) {
        List<CourseSegment> segs = new ArrayList<>();
        for (double d = 0; d < totalMeters; d += 200) {
            segs.add(new CourseSegment(d, d + 200, 0.0, 0.0, 0.0, 10.0, 10.0));
        }
        return segs;
    }

    private static AthleteProfile profile(Double fr, Integer target, Double windKmh) {
        return new AthleteProfile(250, 70, null, null, fr, "MIXED", target, null, null, null, "TT", windKmh);
    }

    @Test
    void durabilityFactor_shortCourse_hasNoEffect() {
        assertEquals(1.0, BikePacingService.durabilityFactor(20_000, 0.95), 1e-9);
    }

    @Test
    void durabilityFactor_ironmanCourse_movesTargetUpToThreePercent() {
        assertEquals(1.027, BikePacingService.durabilityFactor(180_000, 0.95), 1e-9);
        assertEquals(0.973, BikePacingService.durabilityFactor(180_000, 0.05), 1e-9);
        assertEquals(1.0, BikePacingService.durabilityFactor(180_000, 0.5), 1e-9);
    }

    @Test
    void computedTarget_longCourse_durableRiderGetsHigherTarget() {
        List<CourseSegment> course = flatCourse(180_000);
        int durable = service.computeEffectiveTarget(course, profile(0.9, null, null), true).power();
        int fragile = service.computeEffectiveTarget(course, profile(0.1, null, null), true).power();
        int neutral = service.computeEffectiveTarget(course, profile(0.5, null, null), true).power();
        assertTrue(durable > neutral && neutral > fragile,
                "durable %d > neutral %d > fragile %d".formatted(durable, neutral, fragile));
    }

    @Test
    void computedTarget_manualTarget_isKept() {
        int power = service.computeEffectiveTarget(flatCourse(180_000), profile(0.9, 200, null), true).power();
        assertEquals(200, power);
    }

    @Test
    void equivalentHeadwind_noWind_isZero_andGrowsWithWind() {
        assertEquals(0.0, BikePacingService.equivalentHeadwindMs(null));
        assertEquals(0.0, BikePacingService.equivalentHeadwindMs(0.0));
        double light = BikePacingService.equivalentHeadwindMs(10.0);
        double strong = BikePacingService.equivalentHeadwindMs(30.0);
        assertTrue(light > 0 && strong > light);
    }

    @Test
    void generateSegments_windySlowerThanCalm() {
        List<CourseSegment> course = flatCourse(40_000);
        double calm = totalTime(service.generateSegments(course, profile(0.5, 220, null)));
        double windy = totalTime(service.generateSegments(course, profile(0.5, 220, 30.0)));
        assertTrue(windy > calm, "windy %.0fs should be slower than calm %.0fs".formatted(windy, calm));
    }

    private static double totalTime(List<PacingSegment> segments) {
        return segments.stream().mapToDouble(PacingSegment::estimatedSegmentTime).sum();
    }
}
