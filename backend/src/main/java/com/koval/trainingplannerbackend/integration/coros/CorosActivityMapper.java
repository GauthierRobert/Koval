package com.koval.trainingplannerbackend.integration.coros;

import com.koval.trainingplannerbackend.training.history.CompletedSession;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Map;

/**
 * Maps a COROS activity record (sport list entry or webhook {@code sportDataList} entry) to a
 * CompletedSession. The FIT file, attached afterwards, supplies the detailed metrics; this only
 * fills the summary so the session is usable even when the FIT download fails.
 *
 * <p>COROS identifies sports with a numeric {@code mode} (+ {@code subMode}): 8 run,
 * 15 trail run, 9 bike, 10 pool swim, 11 open water. Check these against the Partner API sport
 * table; unknown modes map to OTHER.
 */
public class CorosActivityMapper {

    public CompletedSession map(Map<String, Object> record) {
        CompletedSession session = new CompletedSession();
        String sport = sportType(record.get("mode"));
        session.setSportType(sport);
        session.setTitle(title(record, sport));
        session.setCorosActivityId(String.valueOf(record.get("labelId")));

        Long start = epochSeconds(record.get("startTime"));
        if (start != null) {
            session.setCompletedAt(LocalDateTime.ofInstant(Instant.ofEpochSecond(start), ZoneOffset.UTC));
        }
        Number duration = firstNumber(record, "totalTime", "duration");
        Long end = epochSeconds(record.get("endTime"));
        if (duration != null) {
            session.setTotalDurationSeconds(duration.intValue());
        } else if (start != null && end != null && end > start) {
            session.setTotalDurationSeconds((int) (end - start));
        }
        Number distance = firstNumber(record, "distance");
        if (distance != null) session.setTotalDistance(distance.doubleValue());
        Number avgHr = firstNumber(record, "avgHeartRate", "avgHr");
        if (avgHr != null) session.setAvgHR(avgHr.intValue());
        return session;
    }

    static String sportType(Object mode) {
        int value;
        try {
            value = mode == null ? -1 : Integer.parseInt(String.valueOf(mode));
        } catch (NumberFormatException e) {
            return "OTHER";
        }
        return switch (value) {
            case 8, 15 -> "RUNNING";
            case 9 -> "CYCLING";
            case 10, 11 -> "SWIMMING";
            default -> "OTHER";
        };
    }

    private static String title(Map<String, Object> record, String sport) {
        Object name = record.get("name");
        if (name != null && !String.valueOf(name).isBlank()) return String.valueOf(name);
        return switch (sport) {
            case "RUNNING" -> "COROS Run";
            case "CYCLING" -> "COROS Ride";
            case "SWIMMING" -> "COROS Swim";
            default -> "COROS Activity";
        };
    }

    /** COROS timestamps are epoch seconds; tolerate milliseconds. */
    private static Long epochSeconds(Object value) {
        if (!(value instanceof Number n)) return null;
        long v = n.longValue();
        return v > 100_000_000_000L ? v / 1000 : v;
    }

    private static Number firstNumber(Map<String, Object> record, String... keys) {
        for (String key : keys) {
            if (record.get(key) instanceof Number n) return n;
        }
        return null;
    }
}
