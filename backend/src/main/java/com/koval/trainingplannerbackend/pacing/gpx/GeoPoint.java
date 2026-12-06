package com.koval.trainingplannerbackend.pacing.gpx;

/** A latitude/longitude position (degrees) on a GPX course. */
public record GeoPoint(double lat, double lon) {

    /** Linear interpolation between two close points ({@code fraction} 0 = this, 1 = {@code other}). */
    public GeoPoint towards(GeoPoint other, double fraction) {
        return new GeoPoint(lat + fraction * (other.lat - lat), lon + fraction * (other.lon - lon));
    }
}
