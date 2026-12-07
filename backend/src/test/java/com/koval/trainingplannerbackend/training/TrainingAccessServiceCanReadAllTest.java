package com.koval.trainingplannerbackend.training;

import com.koval.trainingplannerbackend.club.membership.ClubMemberStatus;
import com.koval.trainingplannerbackend.club.membership.ClubMembership;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipRepository;
import com.koval.trainingplannerbackend.coach.AthleteAccessService;
import com.koval.trainingplannerbackend.training.model.CyclingTraining;
import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.received.ReceivedTrainingService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** {@link TrainingAccessService#canReadAll} gives {@link TrainingAccessService#canRead} per training. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class TrainingAccessServiceCanReadAllTest {

    @Mock private AthleteAccessService athleteAccessService;
    @Mock private ReceivedTrainingService receivedTrainingService;
    @Mock private ClubMembershipRepository membershipRepository;
    @Mock private TrainingRepository trainingRepository;

    private TrainingAccessService service;

    @BeforeEach
    void setUp() {
        service = new TrainingAccessService(athleteAccessService, receivedTrainingService,
                membershipRepository, trainingRepository);
    }

    private static Training training(String id, String owner, String... clubIds) {
        Training t = new CyclingTraining();
        t.setId(id);
        t.setCreatedBy(owner);
        t.setClubIds(new ArrayList<>(List.of(clubIds)));
        return t;
    }

    @Test
    void matchesCanReadForEveryRule_andChecksEachCreatorOnce() {
        Training own = training("own", "me");
        Training coached1 = training("c1", "athlete");
        Training coached2 = training("c2", "athlete");
        Training club = training("club", "stranger", "club-1");
        Training received = training("recv", "stranger");
        Training hidden = training("hidden", "stranger", "club-2");
        when(athleteAccessService.isCoachOfAthlete("me", "athlete")).thenReturn(true);
        ClubMembership active = new ClubMembership();
        active.setStatus(ClubMemberStatus.ACTIVE);
        when(membershipRepository.findByClubIdAndUserId("club-1", "me")).thenReturn(Optional.of(active));
        when(membershipRepository.findByClubIdAndUserId("club-2", "me")).thenReturn(Optional.empty());
        when(receivedTrainingService.hasReceived("me", "recv")).thenReturn(true);

        List<Training> all = List.of(own, coached1, coached2, club, received, hidden);
        Set<String> readable = service.canReadAll("me", all);

        assertThat(readable).containsExactlyInAnyOrder("own", "c1", "c2", "club", "recv");
        for (Training t : all) {
            assertThat(readable.contains(t.getId())).as(t.getId()).isEqualTo(service.canRead("me", t));
        }
    }

    @Test
    void memoizesCoachCheckPerCreator() {
        when(athleteAccessService.isCoachOfAthlete("me", "athlete")).thenReturn(true);

        service.canReadAll("me", List.of(training("a", "athlete"), training("b", "athlete")));

        verify(athleteAccessService, times(1)).isCoachOfAthlete("me", "athlete");
    }

    @Test
    void nullUser_readsNothing() {
        assertThat(service.canReadAll(null, List.of(training("a", null)))).isEmpty();
    }
}
