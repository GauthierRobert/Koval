package com.koval.trainingplannerbackend.integration.wahoo;

import com.koval.trainingplannerbackend.training.history.CompletedSession;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.Map;
import java.util.Set;

/**
 * Maps a Wahoo workout and its {@code workout_summary} to a CompletedSession. The FIT file,
 * attached afterwards, supplies the detailed metrics; this only fills the summary so the session
 * is usable even when the FIT download fails.
 *
 * <p>Summary units: distance in meters, durations in seconds, speed in m/s, power in watts.
 * Numbers often arrive as strings ({@code "450.00"}). Sports come from {@code workout_type_id}
 * (Wahoo's workout type table: biking 0, 11-16, 49, 61, 64, 68, 70; running 1, 3-5, 67, 71;
 * swimming 25, 26); anything else is OTHER.
 */
public class WahooActivityMapper {

    private static final Set<Integer> BIKING = Set.of(0, 11, 12, 13, 14, 15, 16, 49, 61, 64, 68, 70);
    private static final Set<Integer> RUNNING = Set.of(1, 3, 4, 5, 67, 71);
    private static final Set<Integer> SWIMMING = Set.of(25, 26);

    public CompletedSession map(Map<String, Object> workout, Map<String, Object> summary) {
        CompletedSession session = new CompletedSession();
        String sport = sportType(workout.get("workout_type_id"));
        session.setSportType(sport);
        session.setTitle(title(workout, summary, sport));
        session.setWahooActivityId(String.valueOf(workout.get("id")));

        Instant start = instant(workout.get("starts"));
        if (start != null) session.setCompletedAt(LocalDateTime.ofInstant(start, ZoneOffset.UTC));

        Number total = number(summary.get("duration_total_accum"));
        Number minutes = number(workout.get("minutes"));
        if (total != null) session.setTotalDurationSeconds(total.intValue());
        else if (minutes != null) session.setTotalDurationSeconds(minutes.intValue() * 60);
        Number active = number(summary.get("duration_active_accum"));
        if (active != null) session.setMovingTimeSeconds(active.intValue());

        Number distance = number(summary.get("distance_accum"));
        if (distance != null) session.setTotalDistance(distance.doubleValue());
        Number hr = number(summary.get("heart_rate_avg"));
        if (hr != null) session.setAvgHR(hr.doubleValue());
        Number power = number(summary.get("power_avg"));
        if (power != null) session.setAvgPower(power.doubleValue());
        Number cadence = number(summary.get("cadence_avg"));
        if (cadence != null) session.setAvgCadence(cadence.doubleValue());
        Number speed = number(summary.get("speed_avg"));
        if (speed != null) session.setAvgSpeed(speed.doubleValue());
        return session;
    }

    static String sportType(Object workoutTypeId) {
        Number id = number(workoutTypeId);
        if (id == null) return "OTHER";
        int value = id.intValue();
        if (BIKING.contains(value)) return "CYCLING";
        if (RUNNING.contains(value)) return "RUNNING";
        if (SWIMMING.contains(value)) return "SWIMMING";
        return "OTHER";
    }

    /** The workout's start, parsed from ISO-8601 ({@code 2024-05-01T07:30:00.000Z}). */
    static Instant instant(Object value) {
        if (value == null) return null;
        try {
            return OffsetDateTime.parse(String.valueOf(value)).toInstant();
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    private static String title(Map<String, Object> workout, Map<String, Object> summary, String sport) {
        for (Object name : new Object[]{workout.get("name"), summary.get("name")}) {
            if (name != null && !String.valueOf(name).isBlank()) return String.valueOf(name);
        }
        return switch (sport) {
            case "RUNNING" -> "Wahoo Run";
            case "CYCLING" -> "Wahoo Ride";
            case "SWIMMING" -> "Wahoo Swim";
            default -> "Wahoo Activity";
        };
    }

    /** A JSON number, or a decimal string as Wahoo sends most summary values; null otherwise. */
    static Number number(Object value) {
        if (value instanceof Number n) return n;
        if (value instanceof String s && !s.isBlank()) {
            try {
                return Double.parseDouble(s.trim());
            } catch (NumberFormatException e) {
                return null;
            }
        }
        return null;
    }
}
