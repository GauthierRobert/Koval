package com.koval.trainingplannerbackend.notification;

import java.time.DateTimeException;
import java.time.ZoneId;
import java.util.Optional;

/** Resolves the IANA time zone stored on a user, with the app's home zone as the fallback. */
public final class UserTimeZones {

    /** Used for users whose browser never reported a zone (most users are in Belgium/France). */
    public static final ZoneId DEFAULT_ZONE = ZoneId.of("Europe/Brussels");

    private UserTimeZones() {}

    /** The stored zone, or {@link #DEFAULT_ZONE} when it is missing or not a valid zone id. */
    public static ZoneId resolve(String timeZone) {
        return normalize(timeZone).map(ZoneId::of).orElse(DEFAULT_ZONE);
    }

    /** The id of a valid zone (e.g. {@code Europe/Paris}), else empty. */
    public static Optional<String> normalize(String timeZone) {
        if (timeZone == null || timeZone.isBlank() || timeZone.length() > 64) {
            return Optional.empty();
        }
        try {
            ZoneId zone = ZoneId.of(timeZone.trim());
            return Optional.of(zone.getId());
        } catch (DateTimeException e) {
            return Optional.empty();
        }
    }
}
