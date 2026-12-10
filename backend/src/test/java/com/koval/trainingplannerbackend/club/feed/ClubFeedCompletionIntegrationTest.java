package com.koval.trainingplannerbackend.club.feed;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import com.koval.trainingplannerbackend.club.session.ClubTrainingSession;
import com.koval.trainingplannerbackend.club.session.ClubTrainingSessionRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.LocalDateTime;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/** Session completions are appended to the feed event atomically, never by rewriting it whole. */
class ClubFeedCompletionIntegrationTest extends BaseIntegrationTest {

    @Autowired
    private ClubFeedService feedService;
    @Autowired
    private ClubFeedEventRepository eventRepository;
    @Autowired
    private ClubTrainingSessionRepository sessionRepository;
    @Autowired
    private ClubFeedEventStore eventStore;

    @Test
    void firstCompletion_createsPinnedEventFromTheSession() {
        String sessionId = session("club1");

        feedService.addCompletionToEvent(sessionId, completion("u1"));

        ClubFeedEvent event = onlyEvent();
        assertThat(event.getClubId()).isEqualTo("club1");
        assertThat(event.getSessionTitle()).isEqualTo("Tuesday intervals");
        assertThat(event.getSessionSport()).isEqualTo("CYCLING");
        assertThat(event.getPinned()).isTrue();
        assertThat(event.getCompletions()).extracting(ClubFeedEvent.CompletionEntry::userId).containsExactly("u1");
    }

    @Test
    void sameUserTwice_isListedOnce() {
        String sessionId = session("club1");

        feedService.addCompletionToEvent(sessionId, completion("u1"));
        feedService.addCompletionToEvent(sessionId, completion("u1"));

        assertThat(onlyEvent().getCompletions()).hasSize(1);
    }

    @Test
    void completion_keepsReactionsAndKudosWrittenByOthers() {
        String sessionId = session("club1");
        feedService.addCompletionToEvent(sessionId, completion("u1"));
        ClubFeedEvent event = onlyEvent();
        eventStore.addEventReaction("club1", event.getId(), "fire", "u9", LocalDateTime.now());
        eventStore.recordKudos(event.getId(), List.of(), "u8");

        feedService.addCompletionToEvent(sessionId, completion("u2"));

        ClubFeedEvent updated = onlyEvent();
        assertThat(updated.getCompletions()).extracting(ClubFeedEvent.CompletionEntry::userId)
                .containsExactly("u1", "u2");
        assertThat(updated.getReactions().get("fire")).containsExactly("u9");
        assertThat(updated.getKudosGivenBy()).containsExactly("u8");
    }

    @Test
    void newCompletionEvent_unpinsThePreviousOneOfTheClub() {
        String first = session("club1");
        String second = session("club1");

        feedService.addCompletionToEvent(first, completion("u1"));
        feedService.addCompletionToEvent(second, completion("u1"));

        Set<Boolean> pinnedBySession = new HashSet<>();
        eventRepository.findAll().forEach(e -> {
            if (e.getClubSessionId().equals(first)) assertThat(e.getPinned()).isFalse();
            if (e.getClubSessionId().equals(second)) assertThat(e.getPinned()).isTrue();
            pinnedBySession.add(e.getPinned());
        });
        assertThat(pinnedBySession).containsExactlyInAnyOrder(true, false);
    }

    private String session(String clubId) {
        ClubTrainingSession session = new ClubTrainingSession();
        session.setClubId(clubId);
        session.setTitle("Tuesday intervals");
        session.setSport("CYCLING");
        session.setScheduledAt(LocalDateTime.now().minusHours(2));
        session.setGpxData(new byte[1024]);
        return sessionRepository.save(session).getId();
    }

    private static ClubFeedEvent.CompletionEntry completion(String userId) {
        return new ClubFeedEvent.CompletionEntry(userId, "User " + userId, null, "s-" + userId, null,
                LocalDateTime.now());
    }

    private ClubFeedEvent onlyEvent() {
        List<ClubFeedEvent> events = eventRepository.findAll();
        assertThat(events).hasSize(1);
        return events.getFirst();
    }
}
