package com.koval.trainingplannerbackend.club.dto;

import java.util.List;
import java.util.Map;

public record ClubExtendedStatsResponse(
        // Weekly volume totals
        double totalSwimKm,
        double totalBikeKm,
        double totalRunKm,
        int totalSessions,
        int memberCount,
        double totalDurationHours,
        double totalTss,

        // Attendance (past, non-cancelled club sessions of the last four weeks)
        /** Average share of members who actually attended (completed a matching session). */
        double attendanceRate,
        int clubSessionsThisWeek,
        List<RecurringTemplateAttendance> recurringAttendance,

        // Training load
        Map<String, Double> sportDistribution,
        double avgTssPerMember,
        List<WeeklyTrend> weeklyTrends,

        // Member highlights
        List<MemberHighlight> mostActiveMembers,

        /** Average share of members who signed up. */
        double signUpRate,
        /** Attended sign-ups / all sign-ups (0 when nobody signed up). */
        double showUpRate,
        int totalSignUps,
        int totalAttended
) {
    public record RecurringTemplateAttendance(
            String templateId, String templateTitle, String sport,
            String dayOfWeek, String timeOfDay,
            String clubGroupId, String clubGroupName,
            Integer maxParticipants, int eligibleCount,
            List<WeekAttendance> weeks,
            List<AthletePresence> athleteGrid
    ) {}

    /**
     * One week of a recurring session. {@code participantCount} counts sign-ups;
     * {@code attendedCount} is null while the session is still to come.
     */
    public record WeekAttendance(
            String weekLabel, String sessionId,
            boolean cancelled, int participantCount,
            int eligibleCount, double fillPercent,
            Integer attendedCount
    ) {}

    /**
     * {@code weekPresence}: signed up per week (null = no session or cancelled);
     * {@code weekAttended}: actually attended per week (null = no session, cancelled or not yet held).
     */
    public record AthletePresence(
            String userId, String displayName, String profilePicture,
            List<Boolean> weekPresence,
            List<Boolean> weekAttended
    ) {}

    public record WeeklyTrend(String weekLabel, double totalTss, double totalHours,
                              int sessionCount, double attendanceRate, double signUpRate) {}

    public record MemberHighlight(String userId, String displayName, String profilePicture,
                                  double totalHours, int sessionCount, double totalTss) {}
}
