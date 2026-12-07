package com.koval.trainingplannerbackend.club.membership;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.chat.ChatMemberRole;
import com.koval.trainingplannerbackend.chat.ChatMembershipService;
import com.koval.trainingplannerbackend.chat.ChatRoom;
import com.koval.trainingplannerbackend.chat.ChatRoomService;
import com.koval.trainingplannerbackend.chat.MembershipSource;
import com.koval.trainingplannerbackend.club.Club;
import com.koval.trainingplannerbackend.club.ClubRepository;
import com.koval.trainingplannerbackend.club.ClubVisibility;
import com.koval.trainingplannerbackend.club.activity.ClubActivityService;
import com.koval.trainingplannerbackend.club.activity.ClubActivityType;
import com.koval.trainingplannerbackend.club.dto.ClubMemberResponse;
import com.koval.trainingplannerbackend.club.dto.MyClubRoleEntry;
import com.koval.trainingplannerbackend.club.group.ClubGroup;
import com.koval.trainingplannerbackend.club.group.ClubGroupRepository;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.cache.annotation.Caching;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;

@Service
public class ClubMembershipService {

    private final ClubRepository clubRepository;
    private final ClubMembershipRepository membershipRepository;
    private final ClubGroupRepository clubGroupRepository;
    private final UserRepository userRepository;
    private final ClubAuthorizationService authorizationService;
    private final ClubActivityService activityService;
    private final ChatRoomService chatRoomService;
    private final ChatMembershipService chatMembershipService;
    private final ApplicationEventPublisher eventPublisher;

    public ClubMembershipService(ClubRepository clubRepository,
                                 ClubMembershipRepository membershipRepository,
                                 ClubGroupRepository clubGroupRepository,
                                 UserRepository userRepository,
                                 ClubAuthorizationService authorizationService,
                                 ClubActivityService activityService,
                                 ChatRoomService chatRoomService,
                                 ChatMembershipService chatMembershipService,
                                 ApplicationEventPublisher eventPublisher) {
        this.clubRepository = clubRepository;
        this.membershipRepository = membershipRepository;
        this.clubGroupRepository = clubGroupRepository;
        this.userRepository = userRepository;
        this.authorizationService = authorizationService;
        this.activityService = activityService;
        this.chatRoomService = chatRoomService;
        this.chatMembershipService = chatMembershipService;
        this.eventPublisher = eventPublisher;
    }

    @Caching(evict = {
            @CacheEvict(value = "userClubs", key = "#userId"),
            @CacheEvict(value = "clubActiveMemberIds", key = "#clubId")
    })
    @Transactional
    public ClubMembership joinClub(String userId, String clubId) {
        Club club = clubRepository.findById(clubId)
                .orElseThrow(() -> new ResourceNotFoundException("Club not found"));

        Optional<ClubMembership> existing = membershipRepository.findByClubIdAndUserId(clubId, userId);
        if (existing.isPresent()) {
            throw new ValidationException("Already a member or pending");
        }

        ClubMembership membership = new ClubMembership();
        membership.setClubId(clubId);
        membership.setUserId(userId);
        membership.setRole(ClubMemberRole.MEMBER);
        membership.setRequestedAt(LocalDateTime.now());

        if (club.getVisibility() == ClubVisibility.PUBLIC) {
            membership.setStatus(ClubMemberStatus.ACTIVE);
            membership.setJoinedAt(LocalDateTime.now());
            clubRepository.incrementMemberCount(clubId);
            activityService.emitActivity(clubId, ClubActivityType.MEMBER_JOINED, userId, null, null);
            // Auto-join the club chat room on immediate activation.
            ChatRoom clubRoom = chatRoomService.getOrCreateClubRoom(clubId);
            chatMembershipService.ensureMembership(clubRoom, userId, MembershipSource.AUTO, ChatMemberRole.MEMBER);
        } else {
            membership.setStatus(ClubMemberStatus.PENDING);
        }
        return membershipRepository.save(membership);
    }

    @Caching(evict = {
            @CacheEvict(value = "userClubs", key = "#userId"),
            @CacheEvict(value = "clubActiveMemberIds", key = "#clubId")
    })
    @Transactional
    public void leaveClub(String userId, String clubId) {
        ClubMembership membership = membershipRepository.findByClubIdAndUserId(clubId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Not a member"));

        if (membership.getRole() == ClubMemberRole.OWNER) {
            throw new ForbiddenOperationException("Owner cannot leave the club");
        }

        if (membership.getStatus() == ClubMemberStatus.ACTIVE) {
            decrementMemberCount(clubId);
            activityService.emitActivity(clubId, ClubActivityType.MEMBER_LEFT, userId, null, null);
        }
        membershipRepository.delete(membership);
        revokeClubAccess(clubId, userId);
    }

    @Caching(evict = {
            @CacheEvict(value = "userClubs", key = "#result.userId", condition = "#result != null"),
            @CacheEvict(value = "clubActiveMemberIds", key = "#result.clubId", condition = "#result != null")
    })
    @Transactional
    public ClubMembership approveRequest(String adminId, String clubId, String membershipId) {
        authorizationService.requireAdminOrOwner(adminId, clubId);
        ClubMembership target = requireMembershipInClub(membershipId, clubId);
        if (target.getStatus() != ClubMemberStatus.PENDING) {
            throw new ValidationException("Membership request is not pending");
        }

        target.setStatus(ClubMemberStatus.ACTIVE);
        target.setJoinedAt(LocalDateTime.now());
        membershipRepository.save(target);

        if (clubRepository.incrementMemberCount(target.getClubId()) == 0) {
            throw new ResourceNotFoundException("Club not found");
        }
        activityService.emitActivity(target.getClubId(), ClubActivityType.MEMBER_JOINED, target.getUserId(), null, null);
        // Add the newly approved member to the club chat room.
        ChatRoom clubRoom = chatRoomService.getOrCreateClubRoom(target.getClubId());
        chatMembershipService.ensureMembership(clubRoom, target.getUserId(), MembershipSource.AUTO, ChatMemberRole.MEMBER);
        return target;
    }

    public void rejectRequest(String adminId, String clubId, String membershipId) {
        authorizationService.requireAdminOrOwner(adminId, clubId);
        ClubMembership target = requireMembershipInClub(membershipId, clubId);
        if (target.getStatus() != ClubMemberStatus.PENDING) {
            throw new ValidationException("Membership request is not pending");
        }
        membershipRepository.delete(target);
    }

    public static final int DEFAULT_MEMBERS_PAGE_SIZE = 100;
    public static final int MAX_MEMBERS_PAGE_SIZE = 200;

    /** All active members, for internal callers (AI/MCP tools) that summarise a club. */
    public List<ClubMemberResponse> getMembers(String userId, String clubId) {
        return getMembers(userId, clubId, Pageable.unpaged());
    }

    /**
     * One page of active members, oldest membership first (the owner comes first). A page
     * shorter than the requested size is the last one.
     */
    public List<ClubMemberResponse> getMembers(String userId, String clubId, Pageable pageable) {
        authorizationService.requireActiveMember(userId, clubId);
        Pageable sorted = pageable.isPaged()
                ? PageRequest.of(pageable.getPageNumber(), pageable.getPageSize(),
                        Sort.by(Sort.Order.asc("joinedAt"), Sort.Order.asc("_id")))
                : pageable;
        List<ClubMembership> memberships = membershipRepository.findByClubIdAndStatus(
                clubId, ClubMemberStatus.ACTIVE, sorted);

        List<ClubGroup> allGroups = clubGroupRepository.findByClubId(clubId);
        Map<String, List<String>> userGroupsMap = allGroups.stream()
                .flatMap(g -> g.getMemberIds().stream().map(memberId -> Map.entry(memberId, g.getName())))
                .collect(Collectors.groupingBy(Map.Entry::getKey,
                        Collectors.mapping(Map.Entry::getValue, Collectors.toList())));

        // Batch user lookup (N+1 fix)
        List<String> userIds = memberships.stream().map(ClubMembership::getUserId).toList();
        Map<String, User> userMap = findDisplayInfo(userIds).stream()
                .collect(Collectors.toMap(User::getId, u -> u));

        return memberships.stream().map(m -> {
            Optional<User> uOpt = Optional.ofNullable(userMap.get(m.getUserId()));
            return new ClubMemberResponse(
                    m.getId(), m.getUserId(),
                    uOpt.map(User::getDisplayName).orElse(m.getUserId()),
                    uOpt.map(User::getAlias).orElse(null),
                    uOpt.map(User::getProfilePicture).orElse(null),
                    m.getRole(), m.getJoinedAt(),
                    userGroupsMap.getOrDefault(m.getUserId(), List.of()));
        }).toList();
    }

    /** Only displayName/alias/profilePicture are read: projected lookup. */
    private List<User> findDisplayInfo(List<String> userIds) {
        return userIds.isEmpty() ? List.of() : userRepository.findDisplayInfoByIdIn(userIds);
    }

    public List<ClubMemberResponse> getPendingRequests(String adminId, String clubId) {
        authorizationService.requireAdminOrOwner(adminId, clubId);
        List<ClubMembership> pending = membershipRepository.findByClubIdAndStatus(clubId, ClubMemberStatus.PENDING);

        // Batch user lookup (N+1 fix)
        List<String> userIds = pending.stream().map(ClubMembership::getUserId).toList();
        Map<String, User> userMap = findDisplayInfo(userIds).stream()
                .collect(Collectors.toMap(User::getId, u -> u));

        return pending.stream().map(m -> {
            Optional<User> uOpt = Optional.ofNullable(userMap.get(m.getUserId()));
            return new ClubMemberResponse(
                    m.getId(), m.getUserId(),
                    uOpt.map(User::getDisplayName).orElse(m.getUserId()),
                    uOpt.map(User::getAlias).orElse(null),
                    uOpt.map(User::getProfilePicture).orElse(null),
                    m.getRole(), m.getRequestedAt(), List.of());
        }).toList();
    }

    @CacheEvict(value = "userClubs", key = "#result.userId", condition = "#result != null")
    public ClubMembership updateMemberRole(String callerId, String clubId, String membershipId, ClubMemberRole newRole) {
        ClubMembership caller = authorizationService.requireAdminOrOwner(callerId, clubId);
        if (newRole == ClubMemberRole.OWNER) {
            throw new ForbiddenOperationException("Cannot promote a member to OWNER");
        }
        if (newRole == ClubMemberRole.ADMIN && caller.getRole() != ClubMemberRole.OWNER) {
            throw new ForbiddenOperationException("Only the owner can promote members to ADMIN");
        }

        ClubMembership target = requireMembershipInClub(membershipId, clubId);
        if (target.getStatus() != ClubMemberStatus.ACTIVE) {
            throw new ValidationException("Only active members can have their role changed");
        }
        if (target.getRole() == ClubMemberRole.OWNER) {
            throw new ForbiddenOperationException("Cannot change the owner's role");
        }
        if (target.getRole() == ClubMemberRole.ADMIN && caller.getRole() != ClubMemberRole.OWNER) {
            throw new ForbiddenOperationException("Only the owner can change an admin's role");
        }
        target.setRole(newRole);
        return membershipRepository.save(target);
    }

    /** Loads a membership by id and verifies it belongs to the given club (404 otherwise). */
    private ClubMembership requireMembershipInClub(String membershipId, String clubId) {
        return membershipRepository.findById(membershipId)
                .filter(m -> clubId.equals(m.getClubId()))
                .orElseThrow(() -> new ResourceNotFoundException("Membership not found"));
    }

    @Caching(evict = {
            @CacheEvict(value = "userClubs", key = "#result", condition = "#result != null"),
            @CacheEvict(value = "clubActiveMemberIds", key = "#clubId")
    })
    @Transactional
    public String removeMember(String callerId, String clubId, String membershipId) {
        ClubMembership caller = authorizationService.requireAdminOrOwner(callerId, clubId);

        ClubMembership target = requireMembershipInClub(membershipId, clubId);
        if (target.getUserId().equals(callerId)) {
            throw new ForbiddenOperationException("Use leave to remove yourself from the club");
        }
        if (target.getRole() == ClubMemberRole.OWNER) {
            throw new ForbiddenOperationException("Cannot remove the club owner");
        }
        if (target.getRole() == ClubMemberRole.ADMIN && caller.getRole() != ClubMemberRole.OWNER) {
            throw new ForbiddenOperationException("Only the owner can remove an admin");
        }

        String removedUserId = target.getUserId();
        if (target.getStatus() == ClubMemberStatus.ACTIVE) {
            decrementMemberCount(clubId);
            activityService.emitActivity(clubId, ClubActivityType.MEMBER_LEFT, removedUserId, null, null);
        }
        membershipRepository.delete(target);
        revokeClubAccess(clubId, removedUserId);
        return removedUserId;
    }

    /**
     * Atomic {@code memberCount - 1}, clamped at 0. Throws, like the read it replaces, when the club
     * does not exist (only checked when nothing was decremented).
     */
    private void decrementMemberCount(String clubId) {
        if (clubRepository.decrementMemberCount(clubId) == 0 && !clubRepository.existsById(clubId)) {
            throw new ResourceNotFoundException("Club not found");
        }
    }

    /**
     * Revoke everything a (now deleted) membership granted: club-group membership (which would
     * otherwise re-add the user to group chats on the next group sync), chat rooms, and open
     * live-feed streams (via {@link ClubMembershipEndedEvent}).
     */
    private void revokeClubAccess(String clubId, String userId) {
        List<ClubGroup> groups = clubGroupRepository.findByClubIdAndMemberIdsContaining(clubId, userId);
        if (!groups.isEmpty()) {
            groups.forEach(g -> g.getMemberIds().remove(userId));
            clubGroupRepository.saveAll(groups);
        }
        // Soft-leave every chat room in this club so lastReadAt is preserved on rejoin.
        chatMembershipService.deactivateAllForUserInClub(clubId, userId);
        eventPublisher.publishEvent(new ClubMembershipEndedEvent(clubId, userId));
    }

    public List<MyClubRoleEntry> getMyClubRoles(String userId) {
        List<ClubMembership> memberships = membershipRepository.findByUserId(userId).stream()
                .filter(m -> m.getStatus() == ClubMemberStatus.ACTIVE)
                .collect(Collectors.toList());
        List<String> clubIds = memberships.stream().map(ClubMembership::getClubId).toList();
        Map<String, Club> clubMap = clubRepository.findAllById(clubIds).stream()
                .collect(Collectors.toMap(Club::getId, c -> c));

        return memberships.stream()
                .filter(m -> clubMap.containsKey(m.getClubId()))
                .map(m -> {
                    Club c = clubMap.get(m.getClubId());
                    return new MyClubRoleEntry(c.getId(), c.getName(), m.getRole());
                })
                .collect(Collectors.toList());
    }

    /**
     * Returns the active member ids for a club. Result is cached; callers must not
     * mutate the returned list.
     */
    @Cacheable(value = "clubActiveMemberIds", key = "#clubId")
    public List<String> getActiveMemberIds(String clubId) {
        return membershipRepository.findByClubIdAndStatus(clubId, ClubMemberStatus.ACTIVE)
                .stream().map(ClubMembership::getUserId).toList();
    }
}
