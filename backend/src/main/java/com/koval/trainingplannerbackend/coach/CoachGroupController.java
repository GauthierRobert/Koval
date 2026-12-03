package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.training.group.Group;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/coach")
public class CoachGroupController {

    private final CoachGroupService coachGroupService;
    private final CoachService coachService;

    public CoachGroupController(CoachGroupService coachGroupService, CoachService coachService) {
        this.coachGroupService = coachGroupService;
        this.coachService = coachService;
    }

    /**
     * Membership of a personal coach group grants the coach permanent, club-independent access to
     * the athlete's data (see {@link CoachService#isCoachOfAthlete}). It is therefore only allowed
     * for athletes who already joined one of this coach's groups themselves (by redeeming an invite
     * code) — club-derived coaching rights are not consent, and must not survive the athlete
     * leaving the club.
     */
    private void requireDirectAthlete(String coachId, String athleteId) {
        if (!coachService.isDirectCoachOfAthlete(coachId, athleteId)) {
            throw new ForbiddenOperationException(
                    "The athlete must join one of your groups with an invite code first");
        }
    }

    private void requireManagedAthlete(String coachId, String athleteId) {
        if (!coachService.isCoachOfAthlete(coachId, athleteId)) {
            throw new ForbiddenOperationException("Athlete is not managed by this coach");
        }
    }

    @PutMapping("/athletes/{athleteId}/groups")
    public ResponseEntity<List<Group>> setAthleteGroups(
            @PathVariable String athleteId,
            @RequestBody Map<String, List<String>> body) {
        String coachId = SecurityUtils.getCurrentUserId();
        List<String> groupIds = body.get("groups");
        if (groupIds == null) groupIds = List.of();
        // An empty list only removes the athlete from this coach's groups.
        if (groupIds.isEmpty()) {
            requireManagedAthlete(coachId, athleteId);
        } else {
            requireDirectAthlete(coachId, athleteId);
        }
        return ResponseEntity.ok(coachGroupService.setAthleteGroups(coachId, athleteId, groupIds));
    }

    @PostMapping("/athletes/{athleteId}/groups")
    public ResponseEntity<Group> addAthleteGroup(
            @PathVariable String athleteId,
            @RequestBody Map<String, String> body) {
        String coachId = SecurityUtils.getCurrentUserId();
        String groupName = body.get("group");
        if (groupName == null || groupName.isBlank()) {
            throw new ValidationException("Group name is required");
        }
        requireDirectAthlete(coachId, athleteId);
        return ResponseEntity.ok(coachGroupService.addGroupToAthlete(coachId, athleteId, groupName));
    }

    @DeleteMapping("/athletes/{athleteId}/groups/{groupName}")
    public ResponseEntity<Group> removeAthleteGroup(
            @PathVariable String athleteId,
            @PathVariable String groupName) {
        String coachId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(coachGroupService.removeGroupFromAthlete(coachId, athleteId, groupName));
    }

    @GetMapping("/athletes/groups")
    public ResponseEntity<List<Group>> getAllGroups() {
        String coachId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(coachGroupService.getAthleteGroupsForCoach(coachId));
    }
}
