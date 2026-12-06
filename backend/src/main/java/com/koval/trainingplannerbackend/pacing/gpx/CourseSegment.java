package com.koval.trainingplannerbackend.pacing.gpx;

/**
 * A stretch of course between two distances. {@code startPoint}/{@code endPoint} are the GPX positions at
 * either end, used for the travel bearing (per-section wind); they are {@code null} when the course has no
 * coordinates.
 */
public record CourseSegment(
        double startDistance,
        double endDistance,
        double averageGradient,
        double elevationGain,
        double elevationLoss,
        double startElevation,
        double endElevation,
        GeoPoint startPoint,
        GeoPoint endPoint
) {
    /** Segment without coordinates. */
    public CourseSegment(double startDistance, double endDistance, double averageGradient, double elevationGain,
                         double elevationLoss, double startElevation, double endElevation) {
        this(startDistance, endDistance, averageGradient, elevationGain, elevationLoss, startElevation,
                endElevation, null, null);
    }

    public double length() {
        return endDistance - startDistance;
    }

    /** Travel bearing (degrees, 0 = north, clockwise) from start to end, or {@code null} when unknown. */
    public Double bearingDeg() {
        if (startPoint == null || endPoint == null) return null;
        if (startPoint.equals(endPoint)) return null;
        return GeoUtils.initialBearingDeg(startPoint.lat(), startPoint.lon(), endPoint.lat(), endPoint.lon());
    }
}
