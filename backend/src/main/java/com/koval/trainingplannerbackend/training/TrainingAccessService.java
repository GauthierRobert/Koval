package com.koval.trainingplannerbackend.training;

import com.koval.trainingplannerbackend.club.membership.ClubMemberStatus;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipRepository;
import com.koval.trainingplannerbackend.coach.AthleteAccessService;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.received.ReceivedTrainingService;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Objects;

import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * Verifies that a user has access to a training based on ownership, coach relationship, or club membership.
 */
@Service
public class TrainingAccessService {

    private final AthleteAccessService athleteAccessService;
    private final ReceivedTrainingService receivedTrainingService;
    private final ClubMembershipRepository membershipRepository;
    private final TrainingRepository trainingRepository;

    public TrainingAccessService(AthleteAccessService athleteAccessService,
                                 ReceivedTrainingService receivedTrainingService,
                                 ClubMembershipRepository membershipRepository,
                                 TrainingRepository trainingRepository) {
        this.athleteAccessService = athleteAccessService;
        this.receivedTrainingService = receivedTrainingService;
        this.membershipRepository = membershipRepository;
        this.trainingRepository = trainingRepository;
    }

    /**
     * Load a training by a client-supplied id, but only if {@code userId} may read it. Use this
     * whenever a trainingId arrives from a request body, path or MCP argument: fetching it through
     * the repository directly would let any caller reference (and leak) another user's workout.
     *
     * @throws ResourceNotFoundException if the training does not exist
     * @throws AccessDeniedException     if the user may not read it
     */
    public Training loadReadable(String userId, String trainingId) {
        Training training = trainingRepository.findById(trainingId)
                .orElseThrow(() -> new ResourceNotFoundException("Training", trainingId));
        verifyAccess(userId, training);
        return training;
    }

    /** Like {@link #loadReadable} but requires write access (owner or owner's coach). */
    public Training loadWritable(String userId, String trainingId) {
        Training training = trainingRepository.findById(trainingId)
                .orElseThrow(() -> new ResourceNotFoundException("Training", trainingId));
        verifyWriteAccess(userId, training);
        return training;
    }

    /**
     * Verifies that the given user has access to the specified training.
     *
     * <p>Access is granted if any of the following conditions are met:</p>
     * <ul>
     *   <li>The user is the training's creator (owner).</li>
     *   <li>The user is a coach of the training's creator.</li>
     *   <li>The user is an active member of a club the training belongs to.</li>
     *   <li>The user has received the training (e.g., assigned by a coach).</li>
     * </ul>
     *
     * @param userId   the ID of the user requesting access
     * @param training the training to check access for
     * @throws AccessDeniedException if none of the access conditions are met
     */
    public void verifyAccess(String userId, Training training) {
        if (userId == null) throw new AccessDeniedException("You do not have access to this training");
        if (userId.equals(training.getCreatedBy())) return;
        if (athleteAccessService.isCoachOfAthlete(userId, training.getCreatedBy())) return;
        if (isActiveMemberOfAnyClub(userId, training.getClubIds())) return;
        if (receivedTrainingService.hasReceived(userId, training.getId())) return;
        throw new AccessDeniedException("You do not have access to this training");
    }

    /** Non-throwing variant of {@link #verifyAccess}, for filtering collections. */
    public boolean canRead(String userId, Training training) {
        try {
            verifyAccess(userId, training);
            return true;
        } catch (AccessDeniedException e) {
            return false;
        }
    }

    /**
     * {@link #canRead} for several trainings: the ids of those {@code userId} may read. Same rule,
     * with the coach check made once per creator and the club check once per club.
     */
    public Set<String> canReadAll(String userId, Collection<? extends Training> trainings) {
        Set<String> readable = new HashSet<>();
        if (userId == null) return readable;
        Map<String, Boolean> coachOfCreator = new HashMap<>();
        Map<String, Boolean> activeInClub = new HashMap<>();
        for (Training training : trainings) {
            if (canRead(userId, training, coachOfCreator, activeInClub)) readable.add(training.getId());
        }
        return readable;
    }

    private boolean canRead(String userId, Training training, Map<String, Boolean> coachOfCreator,
                            Map<String, Boolean> activeInClub) {
        if (userId.equals(training.getCreatedBy())) return true;
        if (coachOfCreator.computeIfAbsent(training.getCreatedBy(),
                creator -> athleteAccessService.isCoachOfAthlete(userId, creator))) return true;
        if (training.getClubIds() != null && training.getClubIds().stream().anyMatch(cid ->
                activeInClub.computeIfAbsent(cid, id -> isActiveClubMember(userId, id)))) return true;
        return receivedTrainingService.hasReceived(userId, training.getId());
    }

    /**
     * Verifies that the given user may modify or delete the training. Unlike {@link #verifyAccess},
     * club membership or having received the training is NOT enough: only the creator or a coach of
     * the creator may mutate the shared document.
     *
     * @throws AccessDeniedException if the user is neither the owner nor the owner's coach
     */
    public void verifyWriteAccess(String userId, Training training) {
        if (userId.equals(training.getCreatedBy())) return;
        if (training.getCreatedBy() != null && athleteAccessService.isCoachOfAthlete(userId, training.getCreatedBy())) return;
        throw new AccessDeniedException("You do not have permission to modify this training");
    }

    /** One query for all the training's clubs instead of one per club. */
    private boolean isActiveMemberOfAnyClub(String userId, List<String> clubIds) {
        if (clubIds == null) return false;
        List<String> ids = clubIds.stream().filter(Objects::nonNull).toList();
        return !ids.isEmpty()
                && membershipRepository.existsByClubIdInAndUserIdAndStatus(ids, userId, ClubMemberStatus.ACTIVE);
    }

    private boolean isActiveClubMember(String userId, String clubId) {
        if (clubId == null) return false;
        return membershipRepository.findByClubIdAndUserId(clubId, userId)
                .map(m -> m.getStatus() == ClubMemberStatus.ACTIVE)
                .orElse(false);
    }
}
