package com.koval.trainingplannerbackend.race;

/**
 * Lightweight marker of one race on the catalog map: only what a pin and its tooltip need, so the
 * whole upcoming catalog fits in one small response.
 */
public record RaceMapPin(
        String id, String title, String sport,
        String location, String country, String scheduledDate,
        DistanceCategory distanceCategory, boolean verified,
        double latitude, double longitude
) {
    public static RaceMapPin from(Race r) {
        return new RaceMapPin(
                r.getId(), r.getTitle(), r.getSport(),
                r.getLocation(), r.getCountry(), r.getScheduledDate(),
                r.getDistanceCategory(), Boolean.TRUE.equals(r.getVerified()),
                r.getLatitude(), r.getLongitude());
    }
}
