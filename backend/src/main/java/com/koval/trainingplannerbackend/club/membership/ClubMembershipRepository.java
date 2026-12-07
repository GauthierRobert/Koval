package com.koval.trainingplannerbackend.club.membership;

import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface ClubMembershipRepository extends MongoRepository<ClubMembership, String> {
    List<ClubMembership> findByUserId(String userId);
    List<ClubMembership> findByClubId(String clubId);
    List<ClubMembership> findByClubIdAndStatus(String clubId, ClubMemberStatus status);
    List<ClubMembership> findByClubIdAndStatus(String clubId, ClubMemberStatus status, Pageable pageable);
    Optional<ClubMembership> findByClubIdAndUserId(String clubId, String userId);
    List<ClubMembership> findByClubIdInAndStatus(List<String> clubIds, ClubMemberStatus status);
    /** Memberships of the given users only (instead of the whole member list). */
    List<ClubMembership> findByClubIdAndStatusAndUserIdIn(String clubId, ClubMemberStatus status, Collection<String> userIds);

    boolean existsByClubIdInAndUserIdAndStatus(List<String> clubIds, String userId, ClubMemberStatus status);

    /** The user's memberships with the given status among {@code clubIds} (one query for many clubs). */
    List<ClubMembership> findByUserIdAndClubIdInAndStatus(String userId, List<String> clubIds, ClubMemberStatus status);
}
