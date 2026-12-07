package com.koval.trainingplannerbackend.chat;

import com.koval.trainingplannerbackend.club.membership.ClubAuthorizationService;
import com.koval.trainingplannerbackend.club.membership.ClubMemberStatus;
import com.koval.trainingplannerbackend.club.membership.ClubMembership;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipRepository;
import com.koval.trainingplannerbackend.coach.AthleteAccessService;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Set;
import java.util.stream.Collectors;

@Service
public class ChatAuthorizationService {

    private final ChatRoomRepository chatRoomRepository;
    private final ChatRoomMembershipRepository membershipRepository;
    private final ClubMembershipRepository clubMembershipRepository;
    private final ClubAuthorizationService clubAuthorizationService;
    private final AthleteAccessService athleteAccessService;

    public ChatAuthorizationService(ChatRoomRepository chatRoomRepository,
                                    ChatRoomMembershipRepository membershipRepository,
                                    ClubMembershipRepository clubMembershipRepository,
                                    ClubAuthorizationService clubAuthorizationService,
                                    AthleteAccessService athleteAccessService) {
        this.chatRoomRepository = chatRoomRepository;
        this.membershipRepository = membershipRepository;
        this.clubMembershipRepository = clubMembershipRepository;
        this.clubAuthorizationService = clubAuthorizationService;
        this.athleteAccessService = athleteAccessService;
    }

    public ChatRoom requireRoom(String roomId) {
        return chatRoomRepository.findById(roomId)
                .orElseThrow(() -> new ResourceNotFoundException("Chat room not found"));
    }

    public ChatRoomMembership requireRoomAccess(String userId, String roomId) {
        ChatRoomMembership m = membershipRepository.findByRoomIdAndUserId(roomId, userId)
                .orElseThrow(() -> new ForbiddenOperationException("Not a member of this chat room"));
        if (!m.getActive()) throw new ForbiddenOperationException("Not an active member of this chat room");
        return m;
    }

    public void requireCanJoinRoom(String userId, ChatRoom room) {
        if (!room.isJoinable()) throw new ForbiddenOperationException("This room is not joinable");
        if (room.getClubId() == null) throw new ForbiddenOperationException("Only club rooms can be joined");
        clubAuthorizationService.requireActiveMember(userId, room.getClubId());
    }

    /**
     * A DM is allowed between two users who share an active club, or between a coach and one of
     * their athletes (whichever of the two starts it).
     */
    public void requireCanDirectMessage(String userA, String userB) {
        if (userA == null || userB == null || userA.equals(userB)) {
            throw new ForbiddenOperationException("Invalid DM target");
        }
        if (shareActiveClub(userA, userB) || isCoachingRelationship(userA, userB)) {
            return;
        }
        throw new ForbiddenOperationException(
                "You must share a club with this user or be their coach or athlete to start a DM");
    }

    private boolean shareActiveClub(String userA, String userB) {
        Set<String> aClubs = getActiveClubIds(userA);
        // One existence check instead of loading all of userB's memberships.
        return !aClubs.isEmpty() && clubMembershipRepository.existsByClubIdInAndUserIdAndStatus(
                new ArrayList<>(aClubs), userB, ClubMemberStatus.ACTIVE);
    }

    /**
     * Club-derived coaching already implies a shared active club, so only the direct coaching
     * relationship (athlete joined one of the coach's groups) needs checking here, in both directions.
     */
    private boolean isCoachingRelationship(String userA, String userB) {
        return athleteAccessService.isDirectCoachOfAthlete(userA, userB)
                || athleteAccessService.isDirectCoachOfAthlete(userB, userA);
    }

    private Set<String> getActiveClubIds(String userId) {
        return clubMembershipRepository.findByUserId(userId).stream()
                .filter(m -> m.getStatus() == ClubMemberStatus.ACTIVE)
                .map(ClubMembership::getClubId)
                .collect(Collectors.toSet());
    }
}
