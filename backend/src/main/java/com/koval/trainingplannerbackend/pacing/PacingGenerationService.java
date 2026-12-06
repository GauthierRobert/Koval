package com.koval.trainingplannerbackend.pacing;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.pacing.dto.AthleteProfile;
import com.koval.trainingplannerbackend.pacing.dto.PacingPlanResponse;
import com.koval.trainingplannerbackend.pacing.dto.RouteCoordinate;
import com.koval.trainingplannerbackend.pacing.gpx.CourseSegment;
import com.koval.trainingplannerbackend.pacing.gpx.GpxParseResult;
import com.koval.trainingplannerbackend.pacing.gpx.GpxParser;
import com.koval.trainingplannerbackend.race.Race;
import com.koval.trainingplannerbackend.race.RaceService;
import org.springframework.stereotype.Service;

import java.io.ByteArrayInputStream;
import java.util.List;
import java.util.Optional;
import java.util.stream.IntStream;

/**
 * Turns GPX courses (uploaded or attached to a race) and an athlete profile into a pacing plan:
 * parse, repeat loops, resample, fill the profile from the user's settings, validate, then delegate
 * the per-discipline modelling to {@link PacingService}.
 */
@Service
public class PacingGenerationService {

    static final double BIKE_SEGMENT_LENGTH_M = 200.0;
    static final double RUN_SEGMENT_LENGTH_M = 50.0;
    /** Upper bound on repeated laps of a GPX course (e.g. criterium / track loops). */
    static final int MAX_LOOPS = 100;

    /** An uploaded GPX file, free of HTTP types. */
    public record GpxUpload(byte[] bytes, String filename, String contentType) {
        boolean isEmpty() {
            return bytes == null || bytes.length == 0;
        }
    }

    private final GpxParser gpxParser;
    private final PacingService pacingService;
    private final UserService userService;
    private final RaceService raceService;
    private final PacingDefaultsService defaultsService;

    public PacingGenerationService(GpxParser gpxParser, PacingService pacingService, UserService userService,
                                   RaceService raceService, PacingDefaultsService defaultsService) {
        this.gpxParser = gpxParser;
        this.pacingService = pacingService;
        this.userService = userService;
        this.raceService = raceService;
        this.defaultsService = defaultsService;
    }

    /**
     * Plan from uploaded GPX files. BIKE/RUN take {@code gpx} or their discipline file; TRIATHLON needs both
     * {@code bikeGpx} and {@code runGpx}; SWIM needs none.
     */
    public PacingPlanResponse generateFromUpload(String userId, PacingDiscipline disc, GpxUpload gpx,
                                                 GpxUpload bikeGpx, GpxUpload runGpx, AthleteProfile profile,
                                                 int bikeLoops, int runLoops) {
        GpxParseResult bike = null;
        GpxParseResult run = null;
        if (disc == PacingDiscipline.TRIATHLON) {
            bike = parseUpload(require(bikeGpx, "Bike GPX file is required for triathlon pacing"), bikeLoops);
            run = parseUpload(require(runGpx, "Run GPX file is required for triathlon pacing"), runLoops);
        } else if (disc.needsBike) {
            bike = parseUpload(require(firstPresent(bikeGpx, gpx), "GPX file is required for bike pacing"), bikeLoops);
        } else if (disc.needsRun) {
            run = parseUpload(require(firstPresent(runGpx, gpx), "GPX file is required for run pacing"), runLoops);
        }
        return generate(userId, disc, bike, run, profile);
    }

    /** Plan from the GPX courses attached to a race. */
    public PacingPlanResponse generateFromRace(String userId, String raceId, PacingDiscipline disc,
                                               AthleteProfile profile, int bikeLoops, int runLoops) {
        Race race = raceService.getRaceById(raceId);
        GpxParseResult bike = disc.needsBike && race.getBikeGpx() != null
                ? applyLoops(raceService.parseGpx(raceId, "bike"), bikeLoops) : null;
        GpxParseResult run = disc.needsRun && race.getRunGpx() != null
                ? applyLoops(raceService.parseGpx(raceId, "run"), runLoops) : null;
        return generate(userId, disc, bike, run, profile);
    }

    private PacingPlanResponse generate(String userId, PacingDiscipline disc, GpxParseResult bike,
                                        GpxParseResult run, AthleteProfile profile) {
        bike = resample(bike, BIKE_SEGMENT_LENGTH_M);
        run = resample(run, RUN_SEGMENT_LENGTH_M);
        AthleteProfile merged = mergeAndValidate(userId, profile, disc);
        return pacingService.generatePlan(
                Optional.ofNullable(bike).map(GpxParseResult::segments).orElse(null),
                Optional.ofNullable(run).map(GpxParseResult::segments).orElse(null),
                merged, disc.name(),
                Optional.ofNullable(bike).map(GpxParseResult::routeCoordinates).orElse(null),
                Optional.ofNullable(run).map(GpxParseResult::routeCoordinates).orElse(null));
    }

    AthleteProfile mergeAndValidate(String userId, AthleteProfile profile, PacingDiscipline disc) {
        User user = userService.getUserById(userId);
        AthleteProfile base = profile != null ? profile
                : new AthleteProfile(null, null, null, null, null, null, null, null, null, null, (String) null);
        double fatigueDefault = base.fatigueResistance() != null
                ? base.fatigueResistance()
                : defaultsService.defaultFatigueResistance(userId);
        AthleteProfile merged = base.withDefaults(user.getFtp(), user.getWeightKg(),
                user.getFunctionalThresholdPace(), user.getCriticalSwimSpeed(), fatigueDefault);

        if (merged.fatigueResistance() < 0 || merged.fatigueResistance() > 1)
            throw new ValidationException("Fatigue resistance must be between 0 and 1");
        if (merged.windSpeedKmh() != null && (merged.windSpeedKmh() < 0 || merged.windSpeedKmh() > 120))
            throw new ValidationException("Wind speed must be between 0 and 120 km/h");
        if (merged.windDirectionDeg() != null
                && (merged.windDirectionDeg().isNaN() || merged.windDirectionDeg() < 0 || merged.windDirectionDeg() > 360))
            throw new ValidationException("Wind direction must be between 0 and 360 degrees");
        if (disc.needsBike) {
            if (merged.ftp() == null || merged.ftp() <= 0)
                throw new ValidationException("FTP is required for bike pacing");
            if (merged.weightKg() == null || merged.weightKg() <= 0)
                throw new ValidationException("Weight is required for bike pacing");
        }
        if (disc.needsRun && (merged.thresholdPaceSec() == null || merged.thresholdPaceSec() <= 0))
            throw new ValidationException("Threshold pace is required for run pacing");
        if (disc.needsSwim && (merged.swimCssSec() == null || merged.swimCssSec() <= 0))
            throw new ValidationException("Swim CSS is required for swim pacing");
        return merged;
    }

    private GpxParseResult parseUpload(GpxUpload upload, int loops) {
        validateGpxFile(upload);
        return applyLoops(gpxParser.parseWithCoordinates(new ByteArrayInputStream(upload.bytes())), loops);
    }

    private static GpxUpload firstPresent(GpxUpload preferred, GpxUpload fallback) {
        return preferred != null && !preferred.isEmpty() ? preferred : fallback;
    }

    private static GpxUpload require(GpxUpload upload, String message) {
        if (upload == null || upload.isEmpty()) throw new ValidationException(message, "GPX_REQUIRED");
        return upload;
    }

    static void validateGpxFile(GpxUpload file) {
        String contentType = file.contentType();
        String filename = file.filename();
        if (contentType != null && !contentType.contains("xml") && !contentType.contains("gpx")
                && !contentType.equals("application/octet-stream")
                && (filename == null || !filename.toLowerCase().endsWith(".gpx"))) {
            throw new ValidationException("File must be a GPX file", "INVALID_GPX");
        }
    }

    private GpxParseResult resample(GpxParseResult result, double segmentLength) {
        if (result == null) return null;
        return new GpxParseResult(
                gpxParser.resampleToFixedDistance(result.segments(), segmentLength),
                result.routeCoordinates());
    }

    /** Repeats a course {@code loops} times, offsetting distances by the lap length. */
    static GpxParseResult applyLoops(GpxParseResult result, int loops) {
        if (loops <= 1) return result;
        if (loops > MAX_LOOPS) {
            // Each loop duplicates every segment and coordinate — bound it to avoid memory exhaustion.
            throw new ValidationException("Loop count must be at most " + MAX_LOOPS, "TOO_MANY_LOOPS");
        }
        List<CourseSegment> baseSegments = result.segments();
        List<RouteCoordinate> baseCoords = result.routeCoordinates();
        if (baseSegments.isEmpty()) return result;

        double baseDistance = baseSegments.getLast().endDistance();
        List<CourseSegment> loopedSegments = IntStream.range(0, loops)
                .boxed()
                .flatMap(lap -> baseSegments.stream().map(seg -> new CourseSegment(
                        seg.startDistance() + lap * baseDistance, seg.endDistance() + lap * baseDistance,
                        seg.averageGradient(), seg.elevationGain(), seg.elevationLoss(),
                        seg.startElevation(), seg.endElevation(), seg.startPoint(), seg.endPoint())))
                .toList();
        List<RouteCoordinate> loopedCoords = IntStream.range(0, loops)
                .boxed()
                .flatMap(lap -> baseCoords.stream().map(c -> new RouteCoordinate(
                        c.lat(), c.lon(), c.elevation(), c.distance() + lap * baseDistance)))
                .toList();
        return new GpxParseResult(loopedSegments, loopedCoords);
    }
}
