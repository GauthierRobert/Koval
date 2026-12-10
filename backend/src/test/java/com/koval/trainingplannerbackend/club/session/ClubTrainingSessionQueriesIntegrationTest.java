package com.koval.trainingplannerbackend.club.session;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** The projected, participant-filtered session queries used by the calendar and received workouts. */
class ClubTrainingSessionQueriesIntegrationTest extends BaseIntegrationTest {

    private static final LocalDateTime DAY = LocalDateTime.of(2026, 6, 10, 0, 0);

    @Autowired
    private ClubTrainingSessionRepository repository;

    @Test
    void calendarEntries_onlyJoinedSessionsInRange_withoutHeavyFields() {
        String joined = save("club1", DAY.plusHours(18), List.of("athlete", "other"), null);
        save("club1", DAY.plusHours(19), List.of("other"), null);           // not joined
        save("club2", DAY.plusHours(18), List.of("athlete"), null);         // club not asked
        save("club1", DAY.plusDays(3), List.of("athlete"), null);           // out of range

        List<ClubTrainingSession> found = repository.findCalendarEntriesForParticipant(
                List.of("club1"), "athlete", DAY, DAY.plusDays(1));

        assertThat(found).extracting(ClubTrainingSession::getId).containsExactly(joined);
        ClubTrainingSession entry = found.getFirst();
        assertThat(entry.getTitle()).isEqualTo("Session");
        assertThat(entry.getClubId()).isEqualTo("club1");
        assertThat(entry.getScheduledAt()).isEqualTo(DAY.plusHours(18));
        assertThat(entry.getRouteCoordinates()).isNull();
        assertThat(entry.getGpxData()).isNull();
        assertThat(entry.getParticipantIds()).isEmpty();
    }

    @Test
    void linkedSessions_onlyForTheGivenClubs() {
        String kept = save("club1", DAY, List.of("athlete"), "t1");
        save("club2", DAY, List.of("athlete"), "t2");                       // former club
        save("club1", DAY, List.of("athlete"), null);                       // nothing linked

        List<ClubTrainingSession> found = repository.findLinkedSessionsForParticipant("athlete", List.of("club1"));

        assertThat(found).extracting(ClubTrainingSession::getId).containsExactly(kept);
        assertThat(found.getFirst().getLinkedTrainingId()).isEqualTo("t1");
        assertThat(found.getFirst().getRouteCoordinates()).isNull();
    }

    @Test
    void header_carriesOnlyTheFeedFields() {
        String id = save("club1", DAY, List.of("athlete"), "t1");

        ClubTrainingSession header = repository.findHeaderById(id).orElseThrow();

        assertThat(header.getClubId()).isEqualTo("club1");
        assertThat(header.getTitle()).isEqualTo("Session");
        assertThat(header.getGpxData()).isNull();
        assertThat(header.getParticipantIds()).isEmpty();
    }

    private String save(String clubId, LocalDateTime at, List<String> participants, String linkedTrainingId) {
        ClubTrainingSession s = new ClubTrainingSession();
        s.setClubId(clubId);
        s.setTitle("Session");
        s.setSport("CYCLING");
        s.setScheduledAt(at);
        s.setParticipantIds(new ArrayList<>(participants));
        s.setLinkedTrainingId(linkedTrainingId);
        s.setGpxData(new byte[512]);
        s.setRouteCoordinates(new ArrayList<>());
        return repository.save(s).getId();
    }
}
