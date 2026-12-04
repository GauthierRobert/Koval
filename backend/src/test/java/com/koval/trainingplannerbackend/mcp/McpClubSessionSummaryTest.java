package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.club.session.ClubTrainingSession;
import com.koval.trainingplannerbackend.club.session.GroupLinkedTraining;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * listClubSessions must tell a member that a session is cancelled and which workout is attached;
 * the summary used to drop both, so the model announced cancelled rides as on.
 */
class McpClubSessionSummaryTest {

    @Test
    void carriesCancellationAndLinkedWorkouts() {
        ClubTrainingSession s = new ClubTrainingSession();
        s.setId("s1");
        s.setTitle("Sortie du dimanche");
        s.setScheduledAt(LocalDateTime.of(2026, 12, 13, 9, 30));
        s.setCancelled(true);
        s.setCancellationReason("Verglas");
        GroupLinkedTraining link = new GroupLinkedTraining();
        link.setTrainingId("t1");
        link.setTrainingTitle("Endurance 2h");
        s.setLinkedTrainings(List.of(link));

        McpClubTools.ClubSessionSummary summary = McpClubTools.ClubSessionSummary.from(s);

        assertThat(summary.cancelled()).isTrue();
        assertThat(summary.cancellationReason()).isEqualTo("Verglas");
        assertThat(summary.linkedWorkouts())
                .containsExactly(new McpClubTools.LinkedWorkout("t1", "Endurance 2h", null));
    }

    @Test
    void fallsBackToLegacyLinkedTraining() {
        ClubTrainingSession s = new ClubTrainingSession();
        s.setLinkedTrainingId("t9");
        s.setLinkedTrainingTitle("Old link");
        s.setLinkedTrainings(null);

        assertThat(McpClubTools.ClubSessionSummary.from(s).linkedWorkouts())
                .containsExactly(new McpClubTools.LinkedWorkout("t9", "Old link", null));
        assertThat(McpClubTools.ClubSessionSummary.from(s).cancelled()).isFalse();
    }
}
