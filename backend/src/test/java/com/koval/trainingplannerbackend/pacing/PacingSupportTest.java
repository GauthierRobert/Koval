package com.koval.trainingplannerbackend.pacing;

import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.pacing.dto.PacingPlanResponse;
import com.koval.trainingplannerbackend.pacing.dto.PacingSegment;
import com.koval.trainingplannerbackend.pacing.dto.RouteCoordinate;
import com.koval.trainingplannerbackend.pacing.gpx.CourseSegment;
import com.koval.trainingplannerbackend.pacing.gpx.GpxParseResult;
import com.koval.trainingplannerbackend.race.briefing.RaceBriefingResponse.HourlyForecast;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Pure helpers behind pacing defaults, loops and CSV export. */
class PacingSupportTest {

    @Test
    void fatigueResistanceFromFri_mapsGoodFriToNeutral_andClamps() {
        assertEquals(0.5, PacingDefaultsService.fatigueResistanceFromFri(0.75), 1e-9);
        assertEquals(0.67, PacingDefaultsService.fatigueResistanceFromFri(0.80), 1e-9);
        assertEquals(0.05, PacingDefaultsService.fatigueResistanceFromFri(0.40), 1e-9);
        assertEquals(0.95, PacingDefaultsService.fatigueResistanceFromFri(0.99), 1e-9);
    }

    @Test
    void averageRaceWindowWind_averagesDaytimeHoursOnly() {
        List<HourlyForecast> hourly = List.of(
                new HourlyForecast("2026-06-14T03:00", 15.0, 0.0, 50.0, 0),
                new HourlyForecast("2026-06-14T08:00", 18.0, 0.0, 10.0, 0),
                new HourlyForecast("2026-06-14T12:00", 22.0, 0.0, 20.0, 0),
                new HourlyForecast("2026-06-14T13:00", 22.0, 0.0, null, 0));
        assertEquals(15.0, PacingDefaultsService.averageRaceWindowWind(hourly));
        assertNull(PacingDefaultsService.averageRaceWindowWind(List.of()));
    }

    @Test
    void applyLoops_repeatsCourseWithDistanceOffset() {
        GpxParseResult base = new GpxParseResult(
                List.of(new CourseSegment(0, 1000, 1.0, 10, 0, 0, 10)),
                List.of(new RouteCoordinate(43.0, 7.0, 0.0, 0.0), new RouteCoordinate(43.1, 7.1, 10.0, 1000.0)));
        GpxParseResult looped = PacingGenerationService.applyLoops(base, 3);
        assertEquals(3, looped.segments().size());
        assertEquals(3000, looped.segments().getLast().endDistance(), 1e-9);
        assertEquals(6, looped.routeCoordinates().size());
        assertEquals(3000.0, looped.routeCoordinates().getLast().distance(), 1e-9);
    }

    @Test
    void applyLoops_tooManyLoops_rejected() {
        GpxParseResult base = new GpxParseResult(List.of(new CourseSegment(0, 1000, 0, 0, 0, 0, 0)), List.of());
        assertThrows(ValidationException.class, () -> PacingGenerationService.applyLoops(base, 101));
    }

    @Test
    void validateGpxFile_rejectsNonGpxContent() {
        var upload = new PacingGenerationService.GpxUpload(new byte[]{1}, "photo.png", "image/png");
        assertThrows(ValidationException.class, () -> PacingGenerationService.validateGpxFile(upload));
        PacingGenerationService.validateGpxFile(
                new PacingGenerationService.GpxUpload(new byte[]{1}, "course.gpx", "image/png"));
    }

    @Test
    void csv_rendersSegmentsWithCumulativeTime_andNeutralisesFormulas() {
        PacingPlanResponse plan = new PacingPlanResponse(
                List.of(new PacingSegment(0, 1000, "BIKE", 220, null, 36.0, 100, 0.01, "=HYPERLINK(\"x\")", 1.5, 120, -7.2),
                        new PacingSegment(1000, 2000, "BIKE", 230, null, 35.0, 3600, 0.02, null, 2.0, 135, null)),
                null, null, null, null, null, null);
        String[] lines = PacingPlanCsvExporter.toCsv(plan).split("\n");
        assertEquals(PacingPlanCsvExporter.HEADER, lines[0]);
        assertEquals(3, lines.length);
        assertTrue(lines[1].startsWith("\"BIKE\",0.00,1.00,1.5,120,220,,36.0,-7.2,100,0:01:40,0.010,"));
        assertTrue(lines[1].endsWith("\"'=HYPERLINK(\"\"x\"\")\""), lines[1]);
        assertTrue(lines[2].contains(",1:01:40,"), lines[2]);
    }

    @Test
    void fileName_slugifiesLabel() {
        assertEquals("Nice-70-3-race-plan.csv", PacingPlanService.fileName("Nice 70.3 race plan"));
        assertEquals("pacing-plan.csv", PacingPlanService.fileName("///"));
    }
}
