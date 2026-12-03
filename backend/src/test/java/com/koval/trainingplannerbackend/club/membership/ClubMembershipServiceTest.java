package com.koval.trainingplannerbackend.club.membership;

import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.chat.ChatMembershipService;
import com.koval.trainingplannerbackend.chat.ChatRoomService;
import com.koval.trainingplannerbackend.club.Club;
import com.koval.trainingplannerbackend.club.ClubRepository;
import com.koval.trainingplannerbackend.club.activity.ClubActivityService;
import com.koval.trainingplannerbackend.club.group.ClubGroup;
import com.koval.trainingplannerbackend.club.group.ClubGroupRepository;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ClubMembershipServiceTest {

    private static final String CLUB_A = "clubA";
    private static final String CLUB_B = "clubB";

    private ClubMembershipRepository membershipRepository;
    private ClubGroupRepository groupRepository;
    private ClubRepository clubRepository;
    private ChatMembershipService chatMembershipService;
    private ApplicationEventPublisher eventPublisher;
    private ClubMembershipService service;

    @BeforeEach
    void setUp() {
        membershipRepository = mock(ClubMembershipRepository.class);
        groupRepository = mock(ClubGroupRepository.class);
        clubRepository = mock(ClubRepository.class);
        chatMembershipService = mock(ChatMembershipService.class);
        eventPublisher = mock(ApplicationEventPublisher.class);
        service = new ClubMembershipService(clubRepository, membershipRepository, groupRepository,
                mock(UserService.class), new ClubAuthorizationService(membershipRepository),
                mock(ClubActivityService.class), mock(ChatRoomService.class), chatMembershipService,
                eventPublisher);
        when(membershipRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
    }

    @Test
    void updateMemberRole_targetInAnotherClub_isRejected() {
        stub(membership("owner-a", CLUB_A, "attacker", ClubMemberRole.OWNER, ClubMemberStatus.ACTIVE));
        // The attacker's own PENDING request in club B.
        ClubMembership foreign = membership("pending-b", CLUB_B, "attacker", ClubMemberRole.MEMBER, ClubMemberStatus.PENDING);
        when(membershipRepository.findById("pending-b")).thenReturn(Optional.of(foreign));

        assertThrows(ResourceNotFoundException.class,
                () -> service.updateMemberRole("attacker", CLUB_A, "pending-b", ClubMemberRole.ADMIN));
        assertEquals(ClubMemberRole.MEMBER, foreign.getRole());
        verify(membershipRepository, never()).save(any());
    }

    @Test
    void updateMemberRole_pendingTarget_isRejected() {
        stub(membership("owner-a", CLUB_A, "owner", ClubMemberRole.OWNER, ClubMemberStatus.ACTIVE));
        ClubMembership pending = membership("p", CLUB_A, "u2", ClubMemberRole.MEMBER, ClubMemberStatus.PENDING);
        when(membershipRepository.findById("p")).thenReturn(Optional.of(pending));

        assertThrows(ValidationException.class,
                () -> service.updateMemberRole("owner", CLUB_A, "p", ClubMemberRole.COACH));
    }

    @Test
    void updateMemberRole_pendingCallerWithAdminRole_isForbidden() {
        stub(membership("m", CLUB_A, "caller", ClubMemberRole.ADMIN, ClubMemberStatus.PENDING));

        assertThrows(ForbiddenOperationException.class,
                () -> service.updateMemberRole("caller", CLUB_A, "x", ClubMemberRole.COACH));
    }

    @Test
    void updateMemberRole_activeTargetInSameClub_succeeds() {
        stub(membership("owner-a", CLUB_A, "owner", ClubMemberRole.OWNER, ClubMemberStatus.ACTIVE));
        ClubMembership target = membership("t", CLUB_A, "u2", ClubMemberRole.MEMBER, ClubMemberStatus.ACTIVE);
        when(membershipRepository.findById("t")).thenReturn(Optional.of(target));

        ClubMembership saved = service.updateMemberRole("owner", CLUB_A, "t", ClubMemberRole.COACH);
        assertEquals(ClubMemberRole.COACH, saved.getRole());
    }

    @Test
    void approveRequest_membershipOfAnotherClub_isRejected() {
        stub(membership("owner-a", CLUB_A, "owner", ClubMemberRole.OWNER, ClubMemberStatus.ACTIVE));
        when(membershipRepository.findById("pending-b")).thenReturn(Optional.of(
                membership("pending-b", CLUB_B, "u2", ClubMemberRole.MEMBER, ClubMemberStatus.PENDING)));

        assertThrows(ResourceNotFoundException.class, () -> service.approveRequest("owner", CLUB_A, "pending-b"));
    }

    @Test
    void removeMember_stripsGroupsAndPublishesMembershipEnded() {
        stub(membership("owner-a", CLUB_A, "owner", ClubMemberRole.OWNER, ClubMemberStatus.ACTIVE));
        ClubMembership target = membership("t", CLUB_A, "u2", ClubMemberRole.MEMBER, ClubMemberStatus.ACTIVE);
        when(membershipRepository.findById("t")).thenReturn(Optional.of(target));
        Club club = new Club();
        club.setMemberCount(2);
        when(clubRepository.findById(CLUB_A)).thenReturn(Optional.of(club));
        ClubGroup group = new ClubGroup();
        group.setClubId(CLUB_A);
        group.setMemberIds(new ArrayList<>(List.of("u2", "u3")));
        when(groupRepository.findByClubIdAndMemberIdsContaining(CLUB_A, "u2")).thenReturn(List.of(group));

        service.removeMember("owner", CLUB_A, "t");

        assertFalse(group.getMemberIds().contains("u2"));
        verify(groupRepository).saveAll(List.of(group));
        verify(chatMembershipService).deactivateAllForUserInClub(CLUB_A, "u2");
        verify(eventPublisher).publishEvent(new ClubMembershipEndedEvent(CLUB_A, "u2"));
    }

    @Test
    void leaveClub_stripsGroupsAndPublishesMembershipEnded() {
        stub(membership("m", CLUB_A, "u2", ClubMemberRole.MEMBER, ClubMemberStatus.ACTIVE));
        Club club = new Club();
        club.setMemberCount(2);
        when(clubRepository.findById(CLUB_A)).thenReturn(Optional.of(club));
        ClubGroup group = new ClubGroup();
        group.setMemberIds(new ArrayList<>(List.of("u2")));
        when(groupRepository.findByClubIdAndMemberIdsContaining(CLUB_A, "u2")).thenReturn(List.of(group));

        service.leaveClub("u2", CLUB_A);

        assertFalse(group.getMemberIds().contains("u2"));
        verify(eventPublisher).publishEvent(new ClubMembershipEndedEvent(CLUB_A, "u2"));
    }

    private void stub(ClubMembership m) {
        when(membershipRepository.findByClubIdAndUserId(m.getClubId(), m.getUserId())).thenReturn(Optional.of(m));
    }

    static ClubMembership membership(String id, String clubId, String userId,
                                     ClubMemberRole role, ClubMemberStatus status) {
        ClubMembership m = new ClubMembership();
        m.setId(id);
        m.setClubId(clubId);
        m.setUserId(userId);
        m.setRole(role);
        m.setStatus(status);
        return m;
    }
}
