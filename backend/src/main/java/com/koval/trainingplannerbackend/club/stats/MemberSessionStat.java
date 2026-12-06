package com.koval.trainingplannerbackend.club.stats;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

/**
 * Read-only projection of a {@code completed_sessions} document holding only what the club
 * statistics need. Loading this instead of the full {@code CompletedSession} skips power curves,
 * stream data and the other heavy fields of every member's sessions.
 */
public record MemberSessionStat(
        String userId,
        String sportType,
        LocalDateTime completedAt,
        Double tss,
        Integer movingTimeSeconds,
        Integer totalDurationSeconds,
        Double totalDistance,
        List<BlockDistance> blockSummaries) {

    /** The only block summary field the stats read. */
    public record BlockDistance(Double distanceMeters) {}

    /** Fields to project, in Mongo field names. */
    static final String[] FIELDS = {
            "userId", "sportType", "completedAt", "tss", "movingTimeSeconds",
            "totalDurationSeconds", "totalDistance", "blockSummaries.distanceMeters"
    };

    public double tssOrZero() {
        return Optional.ofNullable(tss).orElse(0.0);
    }

    /** Moving time when known, else elapsed time. */
    public int effectiveDurationSec() {
        if (movingTimeSeconds != null && movingTimeSeconds > 0) return movingTimeSeconds;
        return Optional.ofNullable(totalDurationSeconds).orElse(0);
    }

    /** Sum of the block distances. */
    public double blockDistanceMeters() {
        if (blockSummaries == null) return 0;
        return blockSummaries.stream()
                .filter(b -> b != null && b.distanceMeters() != null)
                .mapToDouble(BlockDistance::distanceMeters)
                .sum();
    }

    /** Block distance, falling back to the session's total distance when blocks hold none. */
    public double distanceMeters() {
        double blocks = blockDistanceMeters();
        if (blocks == 0 && totalDistance != null) return totalDistance;
        return blocks;
    }
}
