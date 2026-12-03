package com.koval.trainingplannerbackend.club.group;

import com.koval.trainingplannerbackend.chat.ChatMembershipService;
import com.koval.trainingplannerbackend.chat.ChatRoom;
import com.koval.trainingplannerbackend.chat.ChatRoomService;
import com.koval.trainingplannerbackend.club.invite.ClubInviteCodeService;
import com.koval.trainingplannerbackend.club.membership.ClubAuthorizationService;
import com.koval.trainingplannerbackend.club.membership.ClubMemberStatus;
import com.koval.trainingplannerbackend.club.membership.ClubMembership;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipRepository;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ClubGroupServiceTest {

    @Test
    void groupChatSync_neverReAddsUsersWhoAreNoLongerActiveClubMembers() {
        ClubGroupRepository groupRepo = mock(ClubGroupRepository.class);
        ClubMembershipRepository membershipRepo = mock(ClubMembershipRepository.class);
        ChatRoomService chatRoomService = mock(ChatRoomService.class);
        ChatMembershipService chatMembershipService = mock(ChatMembershipService.class);
        ClubGroupService service = new ClubGroupService(groupRepo, membershipRepo,
                mock(ClubAuthorizationService.class), mock(ClubInviteCodeService.class),
                chatRoomService, chatMembershipService);

        ClubGroup group = new ClubGroup();
        group.setId("g");
        group.setClubId("club");
        // "ghost" left the club but a stale group entry survived.
        group.setMemberIds(new ArrayList<>(List.of("ghost", "alice")));
        when(groupRepo.findById("g")).thenReturn(Optional.of(group));
        ChatRoom room = new ChatRoom();
        room.setId("room");
        when(chatRoomService.getOrCreateGroupRoom("club", "g")).thenReturn(room);
        when(membershipRepo.findByClubIdAndStatus("club", ClubMemberStatus.ACTIVE))
                .thenReturn(List.of(active("alice"), active("bob")));

        service.joinGroupSelf("bob", "club", "g");

        verify(chatMembershipService).syncAutoMembers("room", Set.of("alice", "bob"));
    }

    private static ClubMembership active(String userId) {
        ClubMembership m = new ClubMembership();
        m.setClubId("club");
        m.setUserId(userId);
        m.setStatus(ClubMemberStatus.ACTIVE);
        return m;
    }
}
