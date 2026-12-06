package com.koval.trainingplannerbackend.pacing;

import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.pacing.dto.AthleteProfile;
import com.koval.trainingplannerbackend.pacing.dto.PacingContext;
import com.koval.trainingplannerbackend.pacing.dto.PacingSegment;
import com.koval.trainingplannerbackend.pacing.dto.RouteCoordinate;
import com.koval.trainingplannerbackend.pacing.gpx.CourseSegment;
import com.koval.trainingplannerbackend.pacing.gpx.GeoPoint;
import com.koval.trainingplannerbackend.pacing.gpx.GeoUtils;
import com.koval.trainingplannerbackend.pacing.gpx.GpxParseResult;
import com.koval.trainingplannerbackend.pacing.gpx.GpxParser;
import com.koval.trainingplannerbackend.race.Race;
import com.koval.trainingplannerbackend.race.RaceService;
import com.koval.trainingplannerbackend.race.briefing.RaceBriefingResponse.HourlyForecast;
import com.koval.trainingplannerbackend.race.briefing.RaceBriefingResponse.WeatherForecast;
import com.koval.trainingplannerbackend.race.briefing.WeatherForecastClient;
import com.koval.trainingplannerbackend.training.metrics.PowerCurveService;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Per-section wind: bearings, circular means, head/tail components and their effect on the bike plan. */
class BikeDirectionalWindTest {

    /** ~0.0018° of latitude ≈ 200 m. */
    private static final double LAT_STEP = 0.0018;

    private final BikePacingService service = new BikePacingService(new BikeSpeedService());

    private static AthleteProfile profile(Double windKmh, Double windFromDeg) {
        return new AthleteProfile(250, 70, null, null, 0.5, "MIXED", 220, null, null, null, "TT",
                windKmh, windFromDeg);
    }

    /** Out-and-back: {@code legs} sections due north, then the same number due south, all flat. */
    private static List<CourseSegment> outAndBack(int legs) {
        List<CourseSegment> segs = new ArrayList<>();
        double d = 0;
        for (int i = 0; i < legs; i++, d += 200) {
            segs.add(flat(d, new GeoPoint(43 + i * LAT_STEP, 7), new GeoPoint(43 + (i + 1) * LAT_STEP, 7)));
        }
        for (int i = legs; i > 0; i--, d += 200) {
            segs.add(flat(d, new GeoPoint(43 + i * LAT_STEP, 7), new GeoPoint(43 + (i - 1) * LAT_STEP, 7)));
        }
        return segs;
    }

    private static CourseSegment flat(double start, GeoPoint from, GeoPoint to) {
        return new CourseSegment(start, start + 200, 0.0, 0.0, 0.0, 10.0, 10.0, from, to);
    }

    // ---- geometry ----

    @Test
    void initialBearing_cardinalDirections() {
        assertEquals(0.0, GeoUtils.initialBearingDeg(43, 7, 44, 7), 1e-6);
        assertEquals(180.0, GeoUtils.initialBearingDeg(44, 7, 43, 7), 1e-6);
        assertEquals(90.0, GeoUtils.initialBearingDeg(0, 7, 0, 8), 1e-6);
        assertEquals(270.0, GeoUtils.initialBearingDeg(0, 8, 0, 7), 1e-6);
        assertEquals(45.0, GeoUtils.initialBearingDeg(0, 0, 0.001, 0.001), 0.1);
    }

    @Test
    void courseSegmentBearing_nullWithoutCoordinates() {
        assertNull(new CourseSegment(0, 200, 0, 0, 0, 0, 0).bearingDeg());
        assertNull(flat(0, new GeoPoint(43, 7), new GeoPoint(43, 7)).bearingDeg());
        assertEquals(0.0, flat(0, new GeoPoint(43, 7), new GeoPoint(43.01, 7)).bearingDeg(), 1e-6);
    }

    // ---- wind maths ----

    @Test
    void circularMean_wrapsAroundNorth_andIsSpeedWeighted() {
        assertEquals(0.0, normalize(WindModel.circularMeanDeg(new double[]{350, 10}, new double[]{10, 10})), 1e-6);
        Double weighted = WindModel.circularMeanDeg(new double[]{0, 90}, new double[]{30, 10});
        assertNotNull(weighted);
        assertTrue(weighted > 0 && weighted < 45, "stronger northerly dominates: " + weighted);
        assertNull(WindModel.circularMeanDeg(new double[]{0, 180}, new double[]{10, 10}), "opposite winds cancel");
        assertNull(WindModel.circularMeanDeg(new double[]{90}, new double[]{0}), "calm has no direction");
    }

    @Test
    void headwindComponent_signs() {
        // Northerly wind (blowing from 0°): riding north is a headwind, south a tailwind, east a crosswind.
        assertEquals(10.0, WindModel.headwindComponent(10, 0, 0), 1e-9);
        assertEquals(-10.0, WindModel.headwindComponent(10, 0, 180), 1e-9);
        assertEquals(0.0, WindModel.headwindComponent(10, 0, 90), 1e-9);
        assertEquals(10 * Math.cos(Math.toRadians(60)), WindModel.headwindComponent(10, 300, 0), 1e-9);
    }

    @Test
    void sectionHeadwinds_withoutDirection_keepEquivalentHeadwind() {
        List<CourseSegment> course = outAndBack(3);
        double eq = BikePacingService.equivalentHeadwindMs(20.0);
        for (double h : BikePacingService.sectionHeadwindsMs(course, 20.0, null)) {
            assertEquals(eq, h, 1e-12);
        }
        assertArrayEquals(new double[course.size()], BikePacingService.sectionHeadwindsMs(course, null, 0.0));
        // Direction given but a section without coordinates: falls back to the equivalent headwind.
        List<CourseSegment> noCoords = List.of(new CourseSegment(0, 200, 0, 0, 0, 0, 0));
        assertEquals(eq, BikePacingService.sectionHeadwindsMs(noCoords, 20.0, 0.0)[0], 1e-12);
    }

    // ---- pacing ----

    @Test
    void generateSegments_headwindLegSlower_tailwindLegFaster_thanCalm() {
        List<CourseSegment> course = outAndBack(50); // 10 km north, 10 km back south
        List<PacingSegment> calm = service.generateSegments(course, profile(null, null));
        List<PacingSegment> windy = service.generateSegments(course, profile(25.0, 0.0)); // northerly

        double calmOut = legTime(calm, 0, 50);
        double calmBack = legTime(calm, 50, 100);
        double windOut = legTime(windy, 0, 50);
        double windBack = legTime(windy, 50, 100);
        assertTrue(windOut > calmOut, "headwind leg %.0fs vs calm %.0fs".formatted(windOut, calmOut));
        assertTrue(windBack < calmBack, "tailwind leg %.0fs vs calm %.0fs".formatted(windBack, calmBack));
        assertTrue(windOut + windBack > calmOut + calmBack, "out-and-back wind still costs time overall");

        assertEquals(25.0, windy.get(10).headwindKmh(), 1e-9);
        assertEquals(-25.0, windy.get(80).headwindKmh(), 1e-9);
        calm.forEach(s -> assertNull(s.headwindKmh()));
        assertEquals(0.0, BikePacingService.averageHeadwindKmh(windy), 1e-9);
        assertNull(BikePacingService.averageHeadwindKmh(calm));
    }

    @Test
    void generateSegments_directionAbsent_matchesEquivalentHeadwindModel() {
        List<CourseSegment> withCoords = outAndBack(20);
        List<CourseSegment> withoutCoords = withCoords.stream()
                .map(s -> new CourseSegment(s.startDistance(), s.endDistance(), s.averageGradient(),
                        s.elevationGain(), s.elevationLoss(), s.startElevation(), s.endElevation()))
                .toList();
        List<PacingSegment> a = service.generateSegments(withCoords, profile(20.0, null));
        List<PacingSegment> b = service.generateSegments(withoutCoords, profile(20.0, 90.0));
        double eqKmh = Math.round(BikePacingService.equivalentHeadwindMs(20.0) * 3.6 * 10.0) / 10.0;
        for (int i = 0; i < a.size(); i++) {
            assertEquals(a.get(i).estimatedSegmentTime(), b.get(i).estimatedSegmentTime(), 1e-9);
            assertEquals(eqKmh, a.get(i).headwindKmh(), 1e-9);
        }
    }

    @Test
    void strongTailwind_staysFiniteAndFast() {
        List<CourseSegment> south = outAndBack(10).subList(10, 20);
        List<PacingSegment> segs = service.generateSegments(south, profile(80.0, 0.0));
        segs.forEach(s -> assertTrue(Double.isFinite(s.estimatedSegmentTime()) && s.estimatedSegmentTime() > 0));
    }

    // ---- coordinates survive resampling and loops ----

    @Test
    void resampleAndLoops_keepCoordinatesForBearings() {
        List<CourseSegment> raw = List.of(
                flat(0, new GeoPoint(43, 7), new GeoPoint(43 + LAT_STEP, 7)),
                new CourseSegment(200, 400, 0, 0, 0, 10, 10, new GeoPoint(43 + LAT_STEP, 7),
                        new GeoPoint(43 + LAT_STEP, 7.0025)));
        List<CourseSegment> resampled = new GpxParser().resampleToFixedDistance(raw, 100);
        assertEquals(4, resampled.size());
        assertEquals(0.0, resampled.get(0).bearingDeg(), 0.01);
        assertEquals(90.0, resampled.get(3).bearingDeg(), 0.01);

        GpxParseResult looped = PacingGenerationService.applyLoops(new GpxParseResult(resampled,
                List.of(new RouteCoordinate(43, 7, 10, 0))), 2);
        assertEquals(8, looped.segments().size());
        assertEquals(resampled.get(3).bearingDeg(), looped.segments().get(7).bearingDeg(), 1e-9);
    }

    // ---- forecast defaults ----

    @Test
    void averageRaceWindowWindDirection_circularSpeedWeightedOverRaceWindow() {
        List<HourlyForecast> hourly = List.of(
                new HourlyForecast("2026-06-14T03:00", 15.0, 0.0, 50.0, 0, 180.0), // night: ignored
                new HourlyForecast("2026-06-14T08:00", 18.0, 0.0, 10.0, 0, 350.0),
                new HourlyForecast("2026-06-14T12:00", 22.0, 0.0, 10.0, 0, 10.0),
                new HourlyForecast("2026-06-14T13:00", 22.0, 0.0, 10.0, 0, null));
        assertEquals(0.0, PacingDefaultsService.averageRaceWindowWindDirection(hourly));
        assertNull(PacingDefaultsService.averageRaceWindowWindDirection(List.of(
                new HourlyForecast("2026-06-14T08:00", 18.0, 0.0, 10.0, 0))), "no direction in the forecast");
    }

    @Test
    void context_forDatedRace_defaultsWindSpeedAndDirectionFromForecast() {
        RaceService raceService = mock(RaceService.class);
        WeatherForecastClient weather = mock(WeatherForecastClient.class);
        PowerCurveService powerCurve = mock(PowerCurveService.class);
        Race race = new Race();
        race.setId("race-1");
        race.setScheduledDate("2026-06-14");
        race.setBikeGpx(new byte[]{1});
        when(raceService.getRaceById("race-1")).thenReturn(race);
        when(raceService.getRouteCoordinates("race-1", "bike")).thenReturn(List.of(new RouteCoordinate(43.7, 7.2, 5, 0)));
        when(powerCurve.getBestPowerCurve(any(), any(), any())).thenReturn(Map.of());
        when(weather.fetchRaceDayForecast(43.7, 7.2, "2026-06-14")).thenReturn(Optional.of(new WeatherForecast(
                43.7, 7.2, "Europe/Paris", "open-meteo.com", List.of(
                        new HourlyForecast("2026-06-14T09:00", 20.0, 0.0, 12.0, 0, 260.0),
                        new HourlyForecast("2026-06-14T10:00", 21.0, 0.0, 18.0, 0, 280.0)), null)));

        PacingDefaultsService defaults = new PacingDefaultsService(mock(UserService.class), powerCurve,
                raceService, weather);
        PacingContext context = defaults.context("user-1", "race-1");
        assertEquals("FORECAST", context.windSource());
        assertEquals(15.0, context.windSpeedKmh());
        assertEquals(272.0, context.windDirectionDeg());

        AthleteProfile windOnly = defaults.raceDayWindProfile("race-1");
        assertEquals(15.0, windOnly.windSpeedKmh());
        assertEquals(272.0, windOnly.windDirectionDeg());
        assertNull(windOnly.ftp());
    }

    private static double legTime(List<PacingSegment> segs, int from, int to) {
        return segs.subList(from, to).stream().mapToDouble(PacingSegment::estimatedSegmentTime).sum();
    }

    private static double normalize(Double deg) {
        return deg > 180 ? deg - 360 : deg;
    }
}
