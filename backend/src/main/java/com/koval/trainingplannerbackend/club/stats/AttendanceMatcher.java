package com.koval.trainingplannerbackend.club.stats;

import com.koval.trainingplannerbackend.club.session.ClubTrainingSession;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Decides who actually attended a club session, rather than only signed up for it.
 *
 * <p>A participant attended when they have a completed session that:
 * <ul>
 *   <li>is on the same calendar day as the club session,</li>
 *   <li>is of the same sport (a BRICK club session matches any multisport discipline; a club
 *       session or a completed session without a sport matches any sport), and</li>
 *   <li>was recorded between {@link #WINDOW} before the club session start and {@link #WINDOW}
 *       after its planned end (start + duration).</li>
 * </ul>
 * Only signed-up participants are checked: attendance is a subset of sign-ups.
 */
public final class AttendanceMatcher {

    /** Tolerance around the planned start/end (late uploads, rides started early, time zones). */
    public static final Duration WINDOW = Duration.ofHours(3);

    private static final Set<String> BRICK_DISCIPLINES = Set.of("CYCLING", "RUNNING", "SWIMMING", "BRICK");

    private AttendanceMatcher() {
    }

    /** Participants of {@code clubSession} who attended, given completed sessions grouped by user. */
    public static Set<String> attendees(ClubTrainingSession clubSession,
                                        Map<String, List<MemberSessionStat>> completedByUser) {
        List<String> participants = Optional.ofNullable(clubSession.getParticipantIds()).orElse(List.of());
        Set<String> attended = new HashSet<>();
        for (String participant : participants) {
            List<MemberSessionStat> sessions = completedByUser.getOrDefault(participant, List.of());
            if (sessions.stream().anyMatch(s -> matches(clubSession, s))) attended.add(participant);
        }
        return attended;
    }

    /** Groups sessions by user, for {@link #attendees}. */
    public static Map<String, List<MemberSessionStat>> byUser(Collection<MemberSessionStat> sessions) {
        return sessions.stream()
                .filter(s -> s.userId() != null)
                .collect(Collectors.groupingBy(MemberSessionStat::userId));
    }

    /** Whether one completed session counts as attending the club session. */
    public static boolean matches(ClubTrainingSession clubSession, MemberSessionStat completed) {
        LocalDateTime start = clubSession.getScheduledAt();
        LocalDateTime done = completed.completedAt();
        if (start == null || done == null) return false;
        if (!start.toLocalDate().equals(done.toLocalDate())) return false;
        if (!sportMatches(clubSession.getSport(), completed.sportType())) return false;
        int durationMinutes = Optional.ofNullable(clubSession.getDurationMinutes()).orElse(0);
        LocalDateTime earliest = start.minus(WINDOW);
        LocalDateTime latest = start.plusMinutes(Math.max(durationMinutes, 0)).plus(WINDOW);
        return !done.isBefore(earliest) && !done.isAfter(latest);
    }

    static boolean sportMatches(String clubSport, String completedSport) {
        if (clubSport == null || clubSport.isBlank() || completedSport == null || completedSport.isBlank()) {
            return true;
        }
        if ("BRICK".equalsIgnoreCase(clubSport)) {
            return BRICK_DISCIPLINES.contains(completedSport.toUpperCase());
        }
        return clubSport.equalsIgnoreCase(completedSport);
    }
}
