package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.auth.UserRole;
import com.koval.trainingplannerbackend.config.audit.AuditLog;
import com.koval.trainingplannerbackend.club.Club;
import com.koval.trainingplannerbackend.club.ClubRepository;
import com.koval.trainingplannerbackend.club.dto.MyClubRoleEntry;
import com.koval.trainingplannerbackend.club.membership.ClubMemberRole;
import com.koval.trainingplannerbackend.club.membership.ClubMemberStatus;
import com.koval.trainingplannerbackend.club.membership.ClubMembership;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipRepository;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipService;
import com.koval.trainingplannerbackend.coach.dto.AthleteResponse;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncSourceType;
import com.koval.trainingplannerbackend.integration.sync.events.WorkoutSyncCancelledEvent;
import com.koval.trainingplannerbackend.integration.sync.events.WorkoutSyncCreatedEvent;
import com.koval.trainingplannerbackend.notification.NotificationService;
import org.springframework.context.ApplicationEventPublisher;
import com.koval.trainingplannerbackend.training.TrainingAccessService;
import com.koval.trainingplannerbackend.training.group.Group;
import com.koval.trainingplannerbackend.training.group.GroupService;
import com.koval.trainingplannerbackend.training.received.ReceivedTrainingOrigin;
import com.koval.trainingplannerbackend.training.received.ReceivedTrainingService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Service for Coach-specific operations.
 * These methods are designed to be exposed to the AI model via function calling
 * (coach role only).
 */
@Service
public class CoachService {

    private final UserRepository userRepository;
    private final ScheduledWorkoutRepository scheduledWorkoutRepository;
    private final GroupService groupService;
    private final NotificationService notificationService;
    private final ReceivedTrainingService receivedTrainingService;
    private final ClubMembershipService clubMembershipService;
    private final ClubMembershipRepository clubMembershipRepository;
    private final ClubRepository clubRepository;
    private final ApplicationEventPublisher eventPublisher;
    private final AthleteAccessService athleteAccessService;
    private final TrainingAccessService trainingAccessService;

    public CoachService(UserRepository userRepository,
            ScheduledWorkoutRepository scheduledWorkoutRepository,
            GroupService groupService,
            NotificationService notificationService,
            ReceivedTrainingService receivedTrainingService,
            ClubMembershipService clubMembershipService,
            ClubMembershipRepository clubMembershipRepository,
            ClubRepository clubRepository,
            ApplicationEventPublisher eventPublisher,
            AthleteAccessService athleteAccessService,
            TrainingAccessService trainingAccessService) {
        this.userRepository = userRepository;
        this.scheduledWorkoutRepository = scheduledWorkoutRepository;
        this.groupService = groupService;
        this.notificationService = notificationService;
        this.receivedTrainingService = receivedTrainingService;
        this.clubMembershipService = clubMembershipService;
        this.clubMembershipRepository = clubMembershipRepository;
        this.clubRepository = clubRepository;
        this.eventPublisher = eventPublisher;
        this.athleteAccessService = athleteAccessService;
        this.trainingAccessService = trainingAccessService;
    }

    /**
     * Assign a training to one or more athletes.
     */
    @AuditLog(action = "ASSIGN_TRAINING")
    @Transactional
    public List<ScheduledWorkout> assignTraining(
            String coachId,
            String trainingId,
            List<String> athleteIds,
            LocalDate scheduledDate,
            String notes,
            String groupId) {
        User coach = requireUser(coachId);
        if (coach.getRole() != UserRole.COACH) {
            throw new ForbiddenOperationException("User is not a coach: " + coachId);
        }
        Set<String> coachAthleteIds = new HashSet<>(groupService.getAthleteIdsForCoach(coachId));
        rejectUnknownAthlete(athleteIds, coachAthleteIds,
                id -> "Athlete " + id + " is not assigned to coach " + coachId);

        var origin = resolveGroupOrigin(coachId, groupId, athleteIds);
        return persistAssignments(coach, trainingId, athleteIds, scheduledDate, notes,
                ReceivedTrainingOrigin.COACH_GROUP, origin.id(), origin.name(),
                "New Training Assigned");
    }

    /**
     * Assign a training to athletes from a club context.
     */
    @Transactional
    public List<ScheduledWorkout> assignTrainingFromClub(
            String coachId,
            String trainingId,
            List<String> athleteIds,
            LocalDate scheduledDate,
            String notes,
            String clubId) {
        requireClubCoachRole(coachId, clubId);
        Set<String> activeMemberIds = Set.copyOf(clubMembershipService.getActiveMemberIds(clubId));
        rejectUnknownAthlete(athleteIds, activeMemberIds,
                id -> "Athlete " + id + " is not an active member of club " + clubId);

        User coach = requireUser(coachId);
        String clubName = clubRepository.findById(clubId).map(Club::getName).orElse("Unknown Club");
        return persistAssignments(coach, trainingId, athleteIds, scheduledDate, notes,
                ReceivedTrainingOrigin.CLUB, clubId, clubName, clubName + " — New Training");
    }

    private User requireUser(String userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", userId));
    }

    private void requireClubCoachRole(String coachId, String clubId) {
        boolean hasRole = clubMembershipService.getMyClubRoles(coachId).stream()
                .filter(r -> r.clubId().equals(clubId))
                .anyMatch(r -> r.role() == ClubMemberRole.COACH
                        || r.role() == ClubMemberRole.ADMIN
                        || r.role() == ClubMemberRole.OWNER);
        if (!hasRole) {
            throw new ForbiddenOperationException("User does not have coach/admin/owner role in club: " + clubId);
        }
    }

    private static void rejectUnknownAthlete(List<String> athleteIds, Set<String> allowedIds,
                                             java.util.function.Function<String, String> errorMessage) {
        athleteIds.stream()
                .filter(id -> !allowedIds.contains(id))
                .findFirst()
                .ifPresent(id -> { throw new ValidationException(errorMessage.apply(id)); });
    }

    private record OriginRef(String id, String name) {}

    private OriginRef resolveGroupOrigin(String coachId, String groupId, List<String> athleteIds) {
        String name = null;
        if (groupId != null && !groupId.isBlank()) {
            try {
                name = groupService.getGroupById(groupId).getName();
            } catch (ResourceNotFoundException ignored) {
                // Group was deleted between assignment request and lookup — fall through to infer.
            }
        }
        if (name != null) return new OriginRef(groupId, name);

        // Infer from the first group containing any of the athletes
        Set<String> athleteIdSet = Set.copyOf(athleteIds);
        return groupService.getGroupsForCoach(coachId).stream()
                .filter(g -> g.getAthleteIds().stream().anyMatch(athleteIdSet::contains))
                .findFirst()
                .map(g -> new OriginRef(g.getId(), g.getName()))
                .orElse(new OriginRef(groupId, null));
    }

    private List<ScheduledWorkout> persistAssignments(User coach, String trainingId,
                                                      List<String> athleteIds, LocalDate scheduledDate,
                                                      String notes, ReceivedTrainingOrigin origin,
                                                      String originId, String originName,
                                                      String notificationTitle) {
        // The trainingId comes from the client: the assigner must be able to read it, otherwise
        // assigning would hand another user's workout to the athletes (and leak it back).
        trainingAccessService.loadReadable(coach.getId(), trainingId);
        List<ScheduledWorkout> toSave = athleteIds.stream()
                .map(id -> newPendingWorkout(trainingId, id, coach.getId(), scheduledDate, notes))
                .toList();
        List<ScheduledWorkout> assignments = scheduledWorkoutRepository.saveAll(toSave);

        for (ScheduledWorkout sw : assignments) {
            eventPublisher.publishEvent(new WorkoutSyncCreatedEvent(
                    sw.getAthleteId(), WorkoutSyncSourceType.SCHEDULED_WORKOUT, sw.getId()));
        }

        receivedTrainingService.createReceivedTrainings(
                trainingId, athleteIds, coach.getId(), origin, originId, originName);

        notificationService.sendToUsers(
                athleteIds,
                notificationTitle,
                coach.getDisplayName() + " assigned you a workout for " + scheduledDate,
                Map.of("type", "TRAINING_ASSIGNED",
                       "trainingId", trainingId,
                       "scheduledDate", scheduledDate.toString()),
                "workoutAssigned");
        return assignments;
    }

    /**
     * Allow any user to assign a training to themselves on a specific date.
     */
    public ScheduledWorkout selfAssignTraining(
            String userId,
            String trainingId,
            LocalDate scheduledDate,
            String notes) {
        userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", userId));
        trainingAccessService.loadReadable(userId, trainingId);

        ScheduledWorkout saved = scheduledWorkoutRepository.save(
                newPendingWorkout(trainingId, userId, userId, scheduledDate, notes));
        eventPublisher.publishEvent(new WorkoutSyncCreatedEvent(
                saved.getAthleteId(), WorkoutSyncSourceType.SCHEDULED_WORKOUT, saved.getId()));
        return saved;
    }

    private static ScheduledWorkout newPendingWorkout(String trainingId, String athleteId,
                                                       String assignedBy, LocalDate scheduledDate, String notes) {
        ScheduledWorkout workout = new ScheduledWorkout();
        workout.setTrainingId(trainingId);
        workout.setAthleteId(athleteId);
        workout.setAssignedBy(assignedBy);
        workout.setScheduledDate(scheduledDate);
        workout.setNotes(notes);
        workout.setStatus(ScheduleStatus.PENDING);
        return workout;
    }

    /**
     * Unassign a scheduled workout.
     */
    public void unassignTraining(String scheduledWorkoutId) {
        ScheduledWorkout workout = scheduledWorkoutRepository.findById(scheduledWorkoutId)
                .orElseThrow(() -> new ResourceNotFoundException("Scheduled workout", scheduledWorkoutId));
        scheduledWorkoutRepository.deleteById(scheduledWorkoutId);
        eventPublisher.publishEvent(new WorkoutSyncCancelledEvent(
                workout.getAthleteId(), WorkoutSyncSourceType.SCHEDULED_WORKOUT, scheduledWorkoutId));
    }

    /**
     * Check whether a coach has access to a given athlete (via groups or clubs).
     * Delegates to {@link AthleteAccessService#isCoachOfAthlete}.
     */
    public boolean isCoachOfAthlete(String coachId, String athleteId) {
        return athleteAccessService.isCoachOfAthlete(coachId, athleteId);
    }

    /**
     * The ids among {@code athleteIds} that the coach coaches (same rule as
     * {@link #isCoachOfAthlete}), checked in a couple of queries instead of one round per athlete.
     */
    public Set<String> coachedAmong(String coachId, java.util.Collection<String> athleteIds) {
        return athleteAccessService.coachedAmong(coachId, athleteIds);
    }

    /**
     * True only when the athlete joined one of the coach's personal groups (explicit consent via
     * an invite code) — club-derived coaching rights are not enough.
     */
    public boolean isDirectCoachOfAthlete(String coachId, String athleteId) {
        return athleteAccessService.isDirectCoachOfAthlete(coachId, athleteId);
    }

    /**
     * Get all athletes visible to a coach, combining group athletes and club members.
     *
     * <p>Designed to stay fast at the 150+ athlete scale: builds a single
     * athleteId → group-names lookup map (O(N+G) instead of O(N×G)) and issues
     * one batched club-membership query covering every club the coach manages
     * (instead of one query per club).
     */
    public List<AthleteResponse> getAthletes(String coachId) {
        // Groups loaded once: the group athletes (as CoachGroupService.getCoachAthletes lists them)
        // and their group names both come from them. Users are projected to the listed fields.
        List<Group> coachGroups = groupService.getGroupsForCoach(coachId);
        List<String> groupAthleteIdList = coachGroups.stream()
                .flatMap(g -> g.getAthleteIds().stream())
                .distinct()
                .toList();
        List<User> groupAthletes = groupAthleteIdList.isEmpty() ? List.of()
                : userRepository.findAthleteSummariesByIdIn(groupAthleteIdList);

        List<MyClubRoleEntry> coachRoles = clubMembershipService.getMyClubRoles(coachId).stream()
                .filter(r -> r.role() == ClubMemberRole.COACH
                        || r.role() == ClubMemberRole.ADMIN
                        || r.role() == ClubMemberRole.OWNER)
                .toList();

        // athleteId → group names (built once, looked up O(1) per athlete below)
        Map<String, List<String>> athleteGroupNames = new HashMap<>();
        for (Group group : coachGroups) {
            for (String athleteId : group.getAthleteIds()) {
                athleteGroupNames.computeIfAbsent(athleteId, k -> new ArrayList<>()).add(group.getName());
            }
        }

        // Single batched query for club memberships across all coach-managed clubs,
        // then map clubId → clubName to attach names without re-querying.
        Map<String, String> clubIdToName = coachRoles.stream()
                .collect(Collectors.toMap(MyClubRoleEntry::clubId, MyClubRoleEntry::clubName, (a, b) -> a));
        Map<String, List<String>> userClubNames = clubIdToName.isEmpty()
                ? Map.of()
                : clubMembershipRepository
                        .findByClubIdInAndStatus(new ArrayList<>(clubIdToName.keySet()), ClubMemberStatus.ACTIVE)
                        .stream()
                        .filter(m -> !m.getUserId().equals(coachId))
                        .collect(Collectors.groupingBy(
                                ClubMembership::getUserId,
                                Collectors.mapping(m -> clubIdToName.get(m.getClubId()), Collectors.toList())));

        Set<String> groupAthleteIds = groupAthletes.stream().map(User::getId).collect(Collectors.toSet());
        Set<String> clubOnlyIds = new HashSet<>(userClubNames.keySet());
        clubOnlyIds.removeAll(groupAthleteIds);
        List<User> clubOnlyUsers = clubOnlyIds.isEmpty() ? List.of()
                : userRepository.findAthleteSummariesByIdIn(new ArrayList<>(clubOnlyIds));

        return Stream.concat(
                groupAthletes.stream().map(athlete -> AthleteResponse.from(athlete,
                        athleteGroupNames.getOrDefault(athlete.getId(), List.of()),
                        userClubNames.getOrDefault(athlete.getId(), List.of()), true)),
                clubOnlyUsers.stream().map(athlete -> AthleteResponse.from(athlete, List.of(),
                        userClubNames.getOrDefault(athlete.getId(), List.of()), false))
        ).toList();
    }
}
