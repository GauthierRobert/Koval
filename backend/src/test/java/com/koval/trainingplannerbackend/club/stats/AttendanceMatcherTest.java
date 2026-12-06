package com.koval.trainingplannerbackend.club.stats;

import com.koval.trainingplannerbackend.club.session.ClubTrainingSession;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

class AttendanceMatcherTest {

    private static final LocalDateTime START = LocalDateTime.of(2026, 11, 10, 18, 0);

    private static ClubTrainingSession clubSession(String sport, Integer durationMinutes, List<String> participants) {
        ClubTrainingSession s = new ClubTrainingSession();
        s.setId("cs1");
        s.setSport(sport);
        s.setScheduledAt(START);
        s.setDurationMinutes(durationMinutes);
        s.setParticipantIds(participants);
        return s;
    }

    private static MemberSessionStat completed(String userId, String sport, LocalDateTime at) {
        return new MemberSessionStat(userId, sport, at, 50.0, 3600, 3600, 30000.0, List.of());
    }

    @Test
    void matches_sameSportWithinWindow() {
        assertThat(AttendanceMatcher.matches(clubSession("CYCLING", 90, List.of()),
                completed("u1", "CYCLING", START.plusMinutes(100)))).isTrue();
    }

    @Test
    void matches_windowExtendsPastPlannedEnd() {
        ClubTrainingSession s = clubSession("CYCLING", 120, List.of());
        assertThat(AttendanceMatcher.matches(s, completed("u1", "CYCLING", START.plusMinutes(120 + 180)))).isTrue();
        assertThat(AttendanceMatcher.matches(s, completed("u1", "CYCLING", START.plusMinutes(120 + 181)))).isFalse();
    }

    @Test
    void doesNotMatch_tooEarlyOrOtherDay() {
        ClubTrainingSession s = clubSession("CYCLING", 60, List.of());
        assertThat(AttendanceMatcher.matches(s, completed("u1", "CYCLING", START.minusHours(3).minusMinutes(1)))).isFalse();
        // within 3h of the end but on the next calendar day
        ClubTrainingSession late = clubSession("CYCLING", 60, List.of());
        late.setScheduledAt(LocalDateTime.of(2026, 11, 10, 22, 30));
        assertThat(AttendanceMatcher.matches(late, completed("u1", "CYCLING", LocalDateTime.of(2026, 11, 11, 0, 30)))).isFalse();
    }

    @Test
    void doesNotMatch_otherSport() {
        assertThat(AttendanceMatcher.matches(clubSession("CYCLING", 60, List.of()),
                completed("u1", "RUNNING", START.plusMinutes(30)))).isFalse();
    }

    @Test
    void brickOrUnknownSport_matchesAnyDiscipline() {
        assertThat(AttendanceMatcher.matches(clubSession("BRICK", 60, List.of()),
                completed("u1", "RUNNING", START.plusMinutes(30)))).isTrue();
        assertThat(AttendanceMatcher.matches(clubSession(null, null, List.of()),
                completed("u1", "SWIMMING", START.plusMinutes(30)))).isTrue();
        assertThat(AttendanceMatcher.matches(clubSession("running", 60, List.of()),
                completed("u1", null, START.plusMinutes(30)))).isTrue();
    }

    @Test
    void attendees_onlySignedUpParticipantsWithMatchingSession() {
        ClubTrainingSession s = clubSession("CYCLING", 90, List.of("a", "b", "c"));
        Map<String, List<MemberSessionStat>> byUser = AttendanceMatcher.byUser(List.of(
                completed("a", "CYCLING", START.plusMinutes(95)),
                completed("b", "RUNNING", START.plusMinutes(95)),
                completed("d", "CYCLING", START.plusMinutes(95))));

        assertThat(AttendanceMatcher.attendees(s, byUser)).isEqualTo(Set.of("a"));
    }

    @Test
    void summarizeAttendance_ratesOverMembersAndSignUps() {
        ClubTrainingSession s1 = clubSession("CYCLING", 60, List.of("a", "b"));
        ClubTrainingSession s2 = clubSession("CYCLING", 60, List.of("a"));
        s2.setId("cs2");

        ClubStatsCalculator.AttendanceSummary summary = ClubStatsCalculator.summarizeAttendance(
                List.of(s1, s2), Map.of("cs1", Set.of("a"), "cs2", Set.of("a")), 4);

        assertThat(summary.signUps()).isEqualTo(3);
        assertThat(summary.attended()).isEqualTo(2);
        assertThat(summary.signUpRate()).isEqualTo(3.0 / 8);
        assertThat(summary.attendanceRate()).isEqualTo(2.0 / 8);
        assertThat(summary.showUpRate()).isEqualTo(2.0 / 3);
    }
}
