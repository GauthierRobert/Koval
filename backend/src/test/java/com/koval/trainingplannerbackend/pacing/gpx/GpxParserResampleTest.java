package com.koval.trainingplannerbackend.pacing.gpx;

import org.junit.jupiter.api.Test;

import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * {@link GpxParser#resampleToFixedDistance} walks the segments with a forward cursor. It must give
 * exactly what the original algorithm (a scan from segment 0 for every point, kept below as the
 * oracle) gave, including on irregular input.
 */
class GpxParserResampleTest {

    private final GpxParser parser = new GpxParser();

    @Test
    void matchesOriginalAlgorithm_onRealCourses() throws Exception {
        for (String resource : List.of("gpx/MWC Kona Map Bike 24.gpx", "gpx/IM 70.3 Nice_Bike.gpx")) {
            List<CourseSegment> segments;
            try (InputStream is = getClass().getClassLoader().getResourceAsStream(resource)) {
                segments = parser.parse(is);
            }
            for (double length : new double[]{50.0, 200.0, 1000.0, 7.3}) {
                assertThat(parser.resampleToFixedDistance(segments, length))
                        .isEqualTo(OriginalResample.resample(segments, length));
            }
        }
    }

    @Test
    void matchesOriginalAlgorithm_onIrregularSyntheticCourses() {
        Random random = new Random(42);
        for (int run = 0; run < 300; run++) {
            List<CourseSegment> segments = syntheticCourse(random);
            double length = 1 + random.nextDouble() * 400;
            assertThat(parser.resampleToFixedDistance(segments, length))
                    .as("run %d", run)
                    .isEqualTo(OriginalResample.resample(segments, length));
        }
    }

    /**
     * Mostly increasing distances, with zero-length segments, overlapping or decreasing ends,
     * a start after zero, and sometimes no coordinates.
     */
    private static List<CourseSegment> syntheticCourse(Random random) {
        int n = 1 + random.nextInt(60);
        boolean withPoints = random.nextInt(4) != 0;
        List<CourseSegment> segments = new ArrayList<>(n);
        double distance = random.nextBoolean() ? 0 : random.nextDouble() * 100;
        double elevation = random.nextDouble() * 500;
        for (int i = 0; i < n; i++) {
            double start = distance;
            int shape = random.nextInt(10);
            double end = switch (shape) {
                case 0 -> start;                                  // zero length
                case 1 -> Math.max(0, start - random.nextDouble() * 80); // goes backwards
                default -> start + random.nextDouble() * 300;
            };
            double nextElevation = elevation + (random.nextDouble() - 0.5) * 20;
            GeoPoint startPoint = withPoints ? new GeoPoint(45 + random.nextDouble(), 6 + random.nextDouble()) : null;
            GeoPoint endPoint = withPoints && random.nextInt(20) != 0
                    ? new GeoPoint(45 + random.nextDouble(), 6 + random.nextDouble()) : null;
            segments.add(new CourseSegment(start, end, 0, 0, 0, elevation, nextElevation, startPoint, endPoint));
            distance = end;
            elevation = nextElevation;
        }
        return segments;
    }

    /** Verbatim copy of the algorithm before the forward cursor: the oracle. */
    private static final class OriginalResample {

        static List<CourseSegment> resample(List<CourseSegment> segments, double segmentLengthM) {
            if (segments.isEmpty()) return segments;

            double totalDistance = segments.getLast().endDistance();
            if (totalDistance <= 0) return segments;

            List<CourseSegment> result = new ArrayList<>();
            double cursor = segments.getFirst().startDistance();

            while (cursor < totalDistance) {
                double segEnd = Math.min(cursor + segmentLengthM, totalDistance);
                double startElev = elevationAt(segments, cursor);
                double endElev = elevationAt(segments, segEnd);
                double length = segEnd - cursor;

                double elevChange = endElev - startElev;
                double gradient = length > 0 ? (elevChange / length) * 100.0 : 0.0;
                double elevGain = elevChange > 0 ? elevChange : 0.0;
                double elevLoss = elevChange < 0 ? Math.abs(elevChange) : 0.0;

                result.add(new CourseSegment(
                        Math.round(cursor * 10.0) / 10.0,
                        Math.round(segEnd * 10.0) / 10.0,
                        Math.round(gradient * 100.0) / 100.0,
                        Math.round(elevGain * 10.0) / 10.0,
                        Math.round(elevLoss * 10.0) / 10.0,
                        Math.round(startElev * 10.0) / 10.0,
                        Math.round(endElev * 10.0) / 10.0,
                        pointAt(segments, cursor),
                        pointAt(segments, segEnd)
                ));

                cursor = segEnd;
            }

            return result;
        }

        private static double elevationAt(List<CourseSegment> segments, double distance) {
            for (CourseSegment seg : segments) {
                if (distance <= seg.endDistance()) {
                    double segLength = seg.endDistance() - seg.startDistance();
                    if (segLength <= 0) return seg.startElevation();
                    double fraction = (distance - seg.startDistance()) / segLength;
                    fraction = Math.max(0, Math.min(1, fraction));
                    return seg.startElevation() + fraction * (seg.endElevation() - seg.startElevation());
                }
            }
            return segments.getLast().endElevation();
        }

        private static GeoPoint pointAt(List<CourseSegment> segments, double distance) {
            for (CourseSegment seg : segments) {
                if (distance <= seg.endDistance()) {
                    if (seg.startPoint() == null || seg.endPoint() == null) return null;
                    double segLength = seg.endDistance() - seg.startDistance();
                    if (segLength <= 0) return seg.startPoint();
                    double fraction = Math.max(0, Math.min(1, (distance - seg.startDistance()) / segLength));
                    return seg.startPoint().towards(seg.endPoint(), fraction);
                }
            }
            return segments.getLast().endPoint();
        }
    }
}
