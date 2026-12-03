package com.koval.trainingplannerbackend.club;

import com.koval.trainingplannerbackend.chat.ChatMembershipService;
import com.koval.trainingplannerbackend.chat.ChatRoomService;
import com.koval.trainingplannerbackend.club.activity.ClubActivityService;
import com.koval.trainingplannerbackend.club.dto.ClubDetailResponse;
import com.koval.trainingplannerbackend.club.invite.ClubInviteCodeService;
import com.koval.trainingplannerbackend.club.membership.ClubMemberRole;
import com.koval.trainingplannerbackend.club.membership.ClubMemberStatus;
import com.koval.trainingplannerbackend.club.membership.ClubMembership;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ClubServiceTest {

    private final ClubRepository clubRepository = mock(ClubRepository.class);
    private final ClubMembershipRepository membershipRepository = mock(ClubMembershipRepository.class);
    private final ClubService service = new ClubService(clubRepository, membershipRepository,
            mock(ClubActivityService.class), mock(ClubInviteCodeService.class),
            mock(ChatRoomService.class), mock(ChatMembershipService.class));

    @BeforeEach
    void setUp() {
        Club club = new Club();
        club.setId("c");
        club.setName("Secret Riders");
        club.setDescription("blurb");
        club.setLocation("Hidden HQ");
        club.setOwnerId("owner");
        club.setVisibility(ClubVisibility.PRIVATE);
        club.setCreatedAt(LocalDateTime.now());
        when(clubRepository.findById("c")).thenReturn(Optional.of(club));
    }

    @Test
    void privateClub_outsiderSeesOnlyPublicFields() {
        ClubDetailResponse r = service.getClubDetail("c", "outsider");

        assertEquals("Secret Riders", r.name());
        assertNull(r.location());
        assertNull(r.ownerId());
        assertNull(r.createdAt());
        assertNull(r.currentMembershipStatus());
    }

    @Test
    void privateClub_pendingRequesterSeesOwnRequestStatus() {
        ClubMembership m = new ClubMembership();
        m.setStatus(ClubMemberStatus.PENDING);
        m.setRole(ClubMemberRole.MEMBER);
        when(membershipRepository.findByClubIdAndUserId("c", "pending")).thenReturn(Optional.of(m));

        ClubDetailResponse r = service.getClubDetail("c", "pending");

        assertEquals("PENDING", r.currentMembershipStatus());
        assertNull(r.location());
    }

    @Test
    void privateClub_activeMemberSeesEverything() {
        ClubMembership m = new ClubMembership();
        m.setStatus(ClubMemberStatus.ACTIVE);
        m.setRole(ClubMemberRole.MEMBER);
        when(membershipRepository.findByClubIdAndUserId("c", "member")).thenReturn(Optional.of(m));

        ClubDetailResponse r = service.getClubDetail("c", "member");

        assertEquals("Hidden HQ", r.location());
        assertEquals("owner", r.ownerId());
    }
}
