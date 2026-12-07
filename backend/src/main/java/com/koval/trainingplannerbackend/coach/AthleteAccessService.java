package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.club.Club;
import com.koval.trainingplannerbackend.club.membership.ClubMemberRole;
import com.koval.trainingplannerbackend.club.membership.ClubMemberStatus;
import com.koval.trainingplannerbackend.club.membership.ClubMembership;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipRepository;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.training.group.Group;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Service;

import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;

/**
 * Single source of truth for "may this user act on that athlete's data?".
 *
 * <p>Kept free of training/schedule dependencies so that lower-level access services
 * (e.g. {@code TrainingAccessService}) can use it without creating a bean cycle with
 * {@link CoachService}.
 */
@Service
public class AthleteAccessService {

    private static final Set<ClubMemberRole> MANAGING_ROLES =
            Set.of(ClubMemberRole.COACH, ClubMemberRole.ADMIN, ClubMemberRole.OWNER);

    private final MongoTemplate mongoTemplate;
    private final ClubMembershipRepository clubMembershipRepository;

    public AthleteAccessService(MongoTemplate mongoTemplate,
                                ClubMembershipRepository clubMembershipRepository) {
        this.mongoTemplate = mongoTemplate;
        this.clubMembershipRepository = clubMembershipRepository;
    }

    /**
     * True when the athlete explicitly joined one of the coach's personal groups (by redeeming
     * one of the coach's invite codes). Club-derived coaching rights do not count.
     */
    public boolean isDirectCoachOfAthlete(String coachId, String athleteId) {
        if (athleteId == null) {
            // {athleteIds: null} would also match groups without the field: no group lists null.
            return directlyCoachedAmong(coachId, null).contains(null);
        }
        return mongoTemplate.exists(new Query(Criteria.where("coachId").is(coachId)
                .and("athleteIds").is(athleteId)), Group.class);
    }

    /**
     * True when {@code coachId} coaches {@code athleteId} either directly (personal group) or
     * through a club where the coach is COACH/ADMIN/OWNER and the athlete is an ACTIVE member.
     */
    public boolean isCoachOfAthlete(String coachId, String athleteId) {
        if (isDirectCoachOfAthlete(coachId, athleteId)) {
            return true;
        }
        List<String> managedClubIds = managedClubIds(coachId);
        if (managedClubIds.isEmpty()) {
            return false;
        }
        return clubMembershipRepository.existsByClubIdInAndUserIdAndStatus(
                managedClubIds, athleteId, ClubMemberStatus.ACTIVE);
    }

    /**
     * The ids among {@code athleteIds} that {@code coachId} coaches, by the same rule as
     * {@link #isCoachOfAthlete} (one query per rule instead of one round per athlete).
     */
    public Set<String> coachedAmong(String coachId, Collection<String> athleteIds) {
        Set<String> wanted = new HashSet<>(athleteIds);
        wanted.remove(null);
        Set<String> coached = new HashSet<>();
        if (wanted.isEmpty()) return coached;
        coached.addAll(directlyCoachedAmong(coachId, wanted));
        wanted.removeAll(coached);
        if (wanted.isEmpty()) return coached;
        List<String> managedClubIds = managedClubIds(coachId);
        if (managedClubIds.isEmpty()) return coached;
        Query members = new Query(Criteria.where("clubId").in(managedClubIds)
                .and("userId").in(wanted)
                .and("status").is(ClubMemberStatus.ACTIVE));
        members.fields().include("userId");
        mongoTemplate.find(members, ClubMembership.class).forEach(m -> coached.add(m.getUserId()));
        return coached;
    }

    /**
     * Athletes of the coach's personal groups, restricted to {@code among} when it is not null.
     */
    private Set<String> directlyCoachedAmong(String coachId, Set<String> among) {
        Criteria criteria = Criteria.where("coachId").is(coachId);
        if (among != null) criteria = criteria.and("athleteIds").in(among);
        Query query = new Query(criteria);
        query.fields().include("athleteIds");
        Set<String> found = new HashSet<>();
        for (Group group : mongoTemplate.find(query, Group.class)) {
            for (String id : group.getAthleteIds()) {
                if (among == null || among.contains(id)) found.add(id);
            }
        }
        return found;
    }

    /**
     * Clubs (that still exist) where the coach is an ACTIVE COACH/ADMIN/OWNER member: the same
     * clubs {@code ClubMembershipService.getMyClubRoles} lists with such a role, ids only.
     */
    private List<String> managedClubIds(String coachId) {
        List<String> candidates = clubMembershipRepository.findByUserId(coachId).stream()
                .filter(m -> m.getStatus() == ClubMemberStatus.ACTIVE)
                .filter(m -> MANAGING_ROLES.contains(m.getRole()))
                .map(ClubMembership::getClubId)
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        if (candidates.isEmpty()) return List.of();
        Query clubs = new Query(Criteria.where("_id").in(candidates));
        clubs.fields().include("_id");
        Set<String> existing = new HashSet<>();
        mongoTemplate.find(clubs, Club.class).forEach(c -> existing.add(c.getId()));
        return candidates.stream().filter(existing::contains).toList();
    }

    /**
     * Resolve whose data a role-aware read targets. A blank, null, or self {@code athleteId}
     * resolves to the caller; any other id requires the caller to hold the COACH role and to
     * coach that athlete.
     *
     * @throws ForbiddenOperationException if the caller is not the coach of {@code athleteId}
     */
    public ResolvedSubject resolveSubject(String callerId, String athleteId) {
        if (athleteId == null || athleteId.isBlank() || athleteId.equals(callerId)) {
            return new ResolvedSubject(callerId, callerId, false);
        }
        SecurityUtils.requireCoach();
        if (!isCoachOfAthlete(callerId, athleteId)) {
            throw new ForbiddenOperationException(
                    "Not authorized: you are not the coach of this athlete");
        }
        return new ResolvedSubject(callerId, athleteId, true);
    }

    /**
     * Outcome of {@link #resolveSubject(String, String)}.
     *
     * @param callerId  the authenticated user making the call
     * @param subjectId whose data should be read (caller or coached athlete)
     * @param coachView true when the caller is reading a coached athlete (not themselves)
     */
    public record ResolvedSubject(String callerId, String subjectId, boolean coachView) {}
}
