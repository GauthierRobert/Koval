package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import com.koval.trainingplannerbackend.training.group.Group;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Coaching rights are not transitive: a coach reading an athlete's sessions through
 * {@code athleteId} must not reach the sessions of people that athlete coaches in turn.
 */
class McpSessionAccessIntegrationTest extends BaseIntegrationTest {

    @Autowired
    private McpHistoryTools historyTools;
    @Autowired
    private CompletedSessionRepository sessionRepository;

    @AfterEach
    void clearContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void coachOfACoach_cannotReachTheSecondCoachsAthletes() throws Exception {
        loginCoach("chain-coach");
        loginCoach("chain-middle");      // coached by chain-coach, coaches chain-victim
        loginAthlete("chain-victim");
        coaches("chain-coach", "chain-middle");
        coaches("chain-middle", "chain-victim");
        String middleSession = saveSession("chain-middle");
        String victimSession = saveSession("chain-victim");

        authenticateAs("chain-coach");

        assertThat(historyTools.getSessionDetail(middleSession, "chain-middle")).isNotNull();
        assertThat(historyTools.getSessionBlocks(middleSession, "chain-middle")).isNotNull();
        assertThatThrownBy(() -> historyTools.getSessionDetail(victimSession, "chain-middle"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> historyTools.getSessionBlocks(victimSession, "chain-middle"))
                .isInstanceOf(IllegalArgumentException.class);
    }

    private void coaches(String coachId, String athleteId) {
        Group group = new Group();
        group.setName("group-" + athleteId);
        group.setCoachId(coachId);
        group.setAthleteIds(new ArrayList<>(List.of(athleteId)));
        mongoTemplate.save(group);
    }

    private String saveSession(String userId) {
        CompletedSession s = new CompletedSession();
        s.setUserId(userId);
        s.setTitle("Ride");
        s.setSportType("CYCLING");
        s.setCompletedAt(LocalDateTime.of(2026, 11, 1, 8, 0));
        s.setTotalDurationSeconds(3600);
        return sessionRepository.save(s).getId();
    }

    private void authenticateAs(String userId) {
        var auth = new UsernamePasswordAuthenticationToken(
                userId, null, List.of(new SimpleGrantedAuthority("ROLE_COACH")));
        SecurityContextHolder.getContext().setAuthentication(auth);
    }
}
