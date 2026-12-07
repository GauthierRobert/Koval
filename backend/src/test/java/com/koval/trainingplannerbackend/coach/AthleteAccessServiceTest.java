package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.club.Club;
import com.koval.trainingplannerbackend.club.membership.ClubMemberRole;
import com.koval.trainingplannerbackend.club.membership.ClubMemberStatus;
import com.koval.trainingplannerbackend.club.membership.ClubMembership;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipRepository;
import com.koval.trainingplannerbackend.training.group.Group;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class AthleteAccessServiceTest {

    @Mock private MongoTemplate mongoTemplate;
    @Mock private ClubMembershipRepository clubMembershipRepository;

    private AthleteAccessService service;

    @BeforeEach
    void setUp() {
        service = new AthleteAccessService(mongoTemplate, clubMembershipRepository);
    }

    private static ClubMembership membership(String clubId, String userId, ClubMemberRole role,
                                             ClubMemberStatus status) {
        ClubMembership m = new ClubMembership();
        m.setClubId(clubId);
        m.setUserId(userId);
        m.setRole(role);
        m.setStatus(status);
        return m;
    }

    private static Club club(String id) {
        Club c = new Club();
        c.setId(id);
        return c;
    }

    private static Group group(String... athleteIds) {
        Group g = new Group();
        g.setAthleteIds(new ArrayList<>(List.of(athleteIds)));
        return g;
    }

    @Test
    void coachedAmong_combinesGroupAndManagedClubAthletes() {
        when(mongoTemplate.find(any(Query.class), eq(Group.class))).thenReturn(List.of(group("ath-1", "other")));
        when(clubMembershipRepository.findByUserId("coach")).thenReturn(List.of(
                membership("club-1", "coach", ClubMemberRole.COACH, ClubMemberStatus.ACTIVE),
                membership("club-2", "coach", ClubMemberRole.MEMBER, ClubMemberStatus.ACTIVE),
                membership("club-3", "coach", ClubMemberRole.OWNER, ClubMemberStatus.PENDING),
                membership("deleted-club", "coach", ClubMemberRole.ADMIN, ClubMemberStatus.ACTIVE)));
        // Only club-1 still exists among the managed candidates.
        when(mongoTemplate.find(argThat((Query q) -> q != null && q.toString().contains("club-1")), eq(Club.class)))
                .thenReturn(List.of(club("club-1")));
        when(mongoTemplate.find(any(Query.class), eq(ClubMembership.class))).thenReturn(List.of(
                membership("club-1", "ath-2", ClubMemberRole.MEMBER, ClubMemberStatus.ACTIVE)));

        assertThat(service.coachedAmong("coach", List.of("ath-1", "ath-2", "ath-3")))
                .containsExactlyInAnyOrder("ath-1", "ath-2");
    }

    @Test
    void coachedAmong_withoutManagedClub_onlyGroupAthletes() {
        when(mongoTemplate.find(any(Query.class), eq(Group.class))).thenReturn(List.of());
        when(clubMembershipRepository.findByUserId("coach")).thenReturn(List.of(
                membership("club-2", "coach", ClubMemberRole.MEMBER, ClubMemberStatus.ACTIVE)));

        assertThat(service.coachedAmong("coach", List.of("ath-1"))).isEmpty();
    }

    @Test
    void isCoachOfAthlete_clubPathRequiresExistingManagedClub() {
        when(mongoTemplate.exists(any(Query.class), eq(Group.class))).thenReturn(false);
        when(clubMembershipRepository.findByUserId("coach")).thenReturn(List.of(
                membership("gone", "coach", ClubMemberRole.OWNER, ClubMemberStatus.ACTIVE)));
        when(mongoTemplate.find(any(Query.class), eq(Club.class))).thenReturn(List.of());
        when(clubMembershipRepository.existsByClubIdInAndUserIdAndStatus(anyList(), eq("ath"),
                eq(ClubMemberStatus.ACTIVE))).thenReturn(true);

        assertThat(service.isCoachOfAthlete("coach", "ath")).isFalse();
    }

    @Test
    void isCoachOfAthlete_directGroup() {
        when(mongoTemplate.exists(any(Query.class), eq(Group.class))).thenReturn(true);

        assertThat(service.isCoachOfAthlete("coach", "ath")).isTrue();
        assertThat(service.isDirectCoachOfAthlete("coach", "ath")).isTrue();
    }
}
