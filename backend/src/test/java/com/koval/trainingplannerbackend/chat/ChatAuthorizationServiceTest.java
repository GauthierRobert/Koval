package com.koval.trainingplannerbackend.chat;

import com.koval.trainingplannerbackend.club.membership.ClubAuthorizationService;
import com.koval.trainingplannerbackend.club.membership.ClubMemberStatus;
import com.koval.trainingplannerbackend.club.membership.ClubMembership;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipRepository;
import com.koval.trainingplannerbackend.coach.AthleteAccessService;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ChatAuthorizationServiceTest {

    private ChatRoomMembershipRepository roomMembershipRepository;
    private ClubMembershipRepository clubMembershipRepository;
    private AthleteAccessService athleteAccessService;
    private ChatAuthorizationService service;

    @BeforeEach
    void setUp() {
        roomMembershipRepository = mock(ChatRoomMembershipRepository.class);
        clubMembershipRepository = mock(ClubMembershipRepository.class);
        athleteAccessService = mock(AthleteAccessService.class);
        service = new ChatAuthorizationService(mock(ChatRoomRepository.class), roomMembershipRepository,
                clubMembershipRepository, mock(ClubAuthorizationService.class), athleteAccessService);
        when(clubMembershipRepository.findByUserId(anyString())).thenReturn(List.of());
        // Same data as findByUserId: an ACTIVE membership of the user in one of the clubs.
        when(clubMembershipRepository.existsByClubIdInAndUserIdAndStatus(anyList(), anyString(), any()))
                .thenAnswer(inv -> {
                    List<String> clubIds = inv.getArgument(0);
                    ClubMemberStatus status = inv.getArgument(2);
                    return clubMembershipRepository.findByUserId(inv.getArgument(1)).stream()
                            .anyMatch(m -> m.getStatus() == status && clubIds.contains(m.getClubId()));
                });
    }

    @Test
    void directMessage_sharedActiveClub_isAllowedWithoutCoachLookup() {
        givenClubs("alice", membership("club-1", ClubMemberStatus.ACTIVE));
        givenClubs("bob", membership("club-1", ClubMemberStatus.ACTIVE));

        assertThatCode(() -> service.requireCanDirectMessage("alice", "bob")).doesNotThrowAnyException();
        verify(athleteAccessService, never()).isDirectCoachOfAthlete(anyString(), anyString());
    }

    @Test
    void directMessage_onlyPendingInSharedClub_isForbidden() {
        givenClubs("alice", membership("club-1", ClubMemberStatus.ACTIVE));
        givenClubs("bob", membership("club-1", ClubMemberStatus.PENDING));

        assertThatThrownBy(() -> service.requireCanDirectMessage("alice", "bob"))
                .isInstanceOf(ForbiddenOperationException.class);
    }

    @Test
    void directMessage_coachToOwnAthlete_isAllowedWithoutSharedClub() {
        when(athleteAccessService.isDirectCoachOfAthlete("coach", "athlete")).thenReturn(true);

        assertThatCode(() -> service.requireCanDirectMessage("coach", "athlete")).doesNotThrowAnyException();
    }

    @Test
    void directMessage_athleteToOwnCoach_isAllowed() {
        when(athleteAccessService.isDirectCoachOfAthlete("coach", "athlete")).thenReturn(true);

        assertThatCode(() -> service.requireCanDirectMessage("athlete", "coach")).doesNotThrowAnyException();
    }

    @Test
    void directMessage_strangers_isForbidden() {
        assertThatThrownBy(() -> service.requireCanDirectMessage("alice", "mallory"))
                .isInstanceOf(ForbiddenOperationException.class);
    }

    @Test
    void directMessage_selfOrNull_isForbidden() {
        assertThatThrownBy(() -> service.requireCanDirectMessage("alice", "alice"))
                .isInstanceOf(ForbiddenOperationException.class);
        assertThatThrownBy(() -> service.requireCanDirectMessage("alice", null))
                .isInstanceOf(ForbiddenOperationException.class);
    }

    @Test
    void roomAccess_inactiveMember_isForbidden() {
        ChatRoomMembership m = new ChatRoomMembership();
        m.setActive(false);
        when(roomMembershipRepository.findByRoomIdAndUserId("room", "alice")).thenReturn(Optional.of(m));

        assertThatThrownBy(() -> service.requireRoomAccess("alice", "room"))
                .isInstanceOf(ForbiddenOperationException.class);
    }

    private void givenClubs(String userId, ClubMembership... memberships) {
        when(clubMembershipRepository.findByUserId(userId)).thenReturn(List.of(memberships));
    }

    private static ClubMembership membership(String clubId, ClubMemberStatus status) {
        ClubMembership m = new ClubMembership();
        m.setClubId(clubId);
        m.setStatus(status);
        return m;
    }
}
