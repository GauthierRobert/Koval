package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.club.dto.MyClubRoleEntry;
import com.koval.trainingplannerbackend.club.membership.ClubMemberRole;
import com.koval.trainingplannerbackend.club.membership.ClubMemberStatus;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipRepository;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipService;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.training.group.GroupService;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * Single source of truth for "may this user act on that athlete's data?".
 *
 * <p>Kept free of training/schedule dependencies so that lower-level access services
 * (e.g. {@code TrainingAccessService}) can use it without creating a bean cycle with
 * {@link CoachService}.
 */
@Service
public class AthleteAccessService {

    private final GroupService groupService;
    private final ClubMembershipService clubMembershipService;
    private final ClubMembershipRepository clubMembershipRepository;

    public AthleteAccessService(GroupService groupService,
                                ClubMembershipService clubMembershipService,
                                ClubMembershipRepository clubMembershipRepository) {
        this.groupService = groupService;
        this.clubMembershipService = clubMembershipService;
        this.clubMembershipRepository = clubMembershipRepository;
    }

    /**
     * True when the athlete explicitly joined one of the coach's personal groups (by redeeming
     * one of the coach's invite codes). Club-derived coaching rights do not count.
     */
    public boolean isDirectCoachOfAthlete(String coachId, String athleteId) {
        return groupService.getAthleteIdsForCoach(coachId).contains(athleteId);
    }

    /**
     * True when {@code coachId} coaches {@code athleteId} either directly (personal group) or
     * through a club where the coach is COACH/ADMIN/OWNER and the athlete is an ACTIVE member.
     */
    public boolean isCoachOfAthlete(String coachId, String athleteId) {
        if (isDirectCoachOfAthlete(coachId, athleteId)) {
            return true;
        }
        List<String> managedClubIds = clubMembershipService.getMyClubRoles(coachId).stream()
                .filter(r -> r.role() == ClubMemberRole.COACH
                        || r.role() == ClubMemberRole.ADMIN
                        || r.role() == ClubMemberRole.OWNER)
                .map(MyClubRoleEntry::clubId)
                .toList();
        if (managedClubIds.isEmpty()) {
            return false;
        }
        return clubMembershipRepository.existsByClubIdInAndUserIdAndStatus(
                managedClubIds, athleteId, ClubMemberStatus.ACTIVE);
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
