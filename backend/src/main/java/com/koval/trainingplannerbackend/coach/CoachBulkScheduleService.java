package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.audit.AuditLog;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncSourceType;
import com.koval.trainingplannerbackend.integration.sync.events.WorkoutSyncCreatedEvent;
import com.koval.trainingplannerbackend.notification.NotificationService;
import com.koval.trainingplannerbackend.training.TrainingAccessService;
import com.koval.trainingplannerbackend.training.group.Group;
import com.koval.trainingplannerbackend.training.group.GroupService;
import com.koval.trainingplannerbackend.training.received.ReceivedTrainingOrigin;
import com.koval.trainingplannerbackend.training.received.ReceivedTrainingService;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * Coach bulk scheduling: copy a week of an athlete's workouts to another week and/or other
 * athletes, and assign one workout to every athlete of a coach group.
 */
@Service
public class CoachBulkScheduleService {

    static final int MAX_TARGET_ATHLETES = 200;

    private final ScheduledWorkoutRepository scheduledWorkoutRepository;
    private final ScheduledWorkoutAccessService accessService;
    private final TrainingAccessService trainingAccessService;
    private final GroupService groupService;
    private final CoachService coachService;
    private final NotificationService notificationService;
    private final UserRepository userRepository;
    private final ApplicationEventPublisher eventPublisher;
    private final ReceivedTrainingService receivedTrainingService;

    public CoachBulkScheduleService(ScheduledWorkoutRepository scheduledWorkoutRepository,
                                    ScheduledWorkoutAccessService accessService,
                                    TrainingAccessService trainingAccessService,
                                    GroupService groupService,
                                    CoachService coachService,
                                    NotificationService notificationService,
                                    UserRepository userRepository,
                                    ApplicationEventPublisher eventPublisher,
                                    ReceivedTrainingService receivedTrainingService) {
        this.receivedTrainingService = receivedTrainingService;
        this.scheduledWorkoutRepository = scheduledWorkoutRepository;
        this.accessService = accessService;
        this.trainingAccessService = trainingAccessService;
        this.groupService = groupService;
        this.coachService = coachService;
        this.notificationService = notificationService;
        this.userRepository = userRepository;
        this.eventPublisher = eventPublisher;
    }

    /**
     * @param sourceAthleteId  athlete whose week is copied
     * @param sourceWeekStart  any day of the source week (normalised to its Monday)
     * @param targetWeekStart  any day of the target week (normalised to its Monday)
     * @param targetAthleteIds athletes receiving the copy; empty or null = the source athlete
     */
    public record CopyWeekRequest(String sourceAthleteId, LocalDate sourceWeekStart,
                                  LocalDate targetWeekStart, List<String> targetAthleteIds) {}

    /** {@code created}: new workouts; {@code skipped}: source workouts whose training the caller cannot read. */
    public record CopyWeekResult(int created, int skipped, List<String> scheduledWorkoutIds) {}

    public record AssignGroupRequest(String groupId, String trainingId, LocalDate scheduledDate, String notes) {}

    /**
     * Copy every scheduled workout of the source athlete's week (whatever its status) into the
     * target week, keeping the weekday, for each target athlete. Copies start PENDING, are
     * assigned by the caller and carry the coach notes but no plan link, result or feedback.
     *
     * @throws ForbiddenOperationException if the caller cannot manage the source or a target athlete
     */
    @AuditLog(action = "COPY_SCHEDULE_WEEK")
    public CopyWeekResult copyWeek(String callerId, CopyWeekRequest request) {
        if (request == null || request.sourceAthleteId() == null
                || request.sourceWeekStart() == null || request.targetWeekStart() == null) {
            throw new ValidationException("sourceAthleteId, sourceWeekStart and targetWeekStart are required");
        }
        LocalDate sourceMonday = monday(request.sourceWeekStart());
        LocalDate targetMonday = monday(request.targetWeekStart());
        List<String> targets = request.targetAthleteIds() == null || request.targetAthleteIds().isEmpty()
                ? List.of(request.sourceAthleteId())
                : List.copyOf(new LinkedHashSet<>(request.targetAthleteIds()));
        if (targets.size() > MAX_TARGET_ATHLETES) {
            throw new ValidationException("Too many target athletes (max " + MAX_TARGET_ATHLETES + ")");
        }
        if (sourceMonday.equals(targetMonday) && targets.contains(request.sourceAthleteId())) {
            throw new ValidationException("Copying a week onto itself for the same athlete would duplicate it");
        }

        // Source first, then each target in order: the first one refused throws.
        List<String> checked = new ArrayList<>(targets.size() + 1);
        checked.add(request.sourceAthleteId());
        checked.addAll(targets);
        accessService.requireAthleteAccessAll(callerId, checked);

        List<ScheduledWorkout> source = scheduledWorkoutRepository
                .findByAthleteIdAndScheduledDateBetween(request.sourceAthleteId(),
                        sourceMonday.minusDays(1), sourceMonday.plusDays(7))
                .stream()
                .filter(sw -> sw.getScheduledDate() != null
                        && !sw.getScheduledDate().isBefore(sourceMonday)
                        && sw.getScheduledDate().isBefore(sourceMonday.plusDays(7)))
                .toList();

        Map<String, Boolean> readable = new HashMap<>();
        long shiftDays = ChronoUnit.DAYS.between(sourceMonday, targetMonday);
        List<ScheduledWorkout> copies = new ArrayList<>();
        int skipped = 0;
        for (ScheduledWorkout sw : source) {
            if (sw.getTrainingId() == null
                    || !readable.computeIfAbsent(sw.getTrainingId(), id -> canRead(callerId, id))) {
                skipped++;
                continue;
            }
            for (String athleteId : targets) {
                copies.add(newPending(sw.getTrainingId(), athleteId, callerId,
                        sw.getScheduledDate().plusDays(shiftDays), sw.getNotes()));
            }
        }
        if (copies.isEmpty()) return new CopyWeekResult(0, skipped, List.of());

        List<ScheduledWorkout> saved = scheduledWorkoutRepository.saveAll(copies);
        saved.forEach(this::publishCreated);
        // Like a regular assignment: the athletes must be able to open the copied trainings.
        List<String> otherAthletes = targets.stream().filter(id -> !id.equals(callerId)).toList();
        if (!otherAthletes.isEmpty()) {
            receivedTrainingService.createReceivedTrainingsForAll(
                    saved.stream().map(ScheduledWorkout::getTrainingId).distinct().toList(),
                    otherAthletes, callerId, ReceivedTrainingOrigin.COACH_GROUP, null, null);
        }
        notifyAthletes(callerId, targets, "New week planned",
                " planned your week of " + targetMonday, Map.of("type", "TRAINING_ASSIGNED",
                        "scheduledDate", targetMonday.toString()));
        return new CopyWeekResult(saved.size(), skipped, saved.stream().map(ScheduledWorkout::getId).toList());
    }

    /**
     * Assign one training to every athlete of one of the caller's coach groups, through the
     * regular coach assignment path (access checks, received trainings, notification).
     *
     * @throws ForbiddenOperationException if the group belongs to another coach
     */
    public List<ScheduledWorkout> assignToGroup(String coachId, AssignGroupRequest request) {
        if (request == null || request.groupId() == null || request.trainingId() == null
                || request.scheduledDate() == null) {
            throw new ValidationException("groupId, trainingId and scheduledDate are required");
        }
        Group group = groupService.getGroupById(request.groupId());
        if (!coachId.equals(group.getCoachId())) {
            throw new ForbiddenOperationException("Not authorized to assign to this group");
        }
        List<String> athleteIds = group.getAthleteIds().stream().filter(Objects::nonNull).distinct().toList();
        if (athleteIds.isEmpty()) {
            throw new ValidationException("This group has no athletes");
        }
        return coachService.assignTraining(coachId, request.trainingId(), athleteIds,
                request.scheduledDate(), request.notes(), group.getId());
    }

    private boolean canRead(String callerId, String trainingId) {
        try {
            trainingAccessService.loadReadable(callerId, trainingId);
            return true;
        } catch (AccessDeniedException | ForbiddenOperationException | ResourceNotFoundException e) {
            return false;
        }
    }

    private void publishCreated(ScheduledWorkout sw) {
        eventPublisher.publishEvent(new WorkoutSyncCreatedEvent(
                sw.getAthleteId(), WorkoutSyncSourceType.SCHEDULED_WORKOUT, sw.getId()));
    }

    private void notifyAthletes(String callerId, List<String> athleteIds, String title, String bodySuffix,
                                Map<String, String> data) {
        Set<String> others = new LinkedHashSet<>(athleteIds);
        others.remove(callerId);
        if (others.isEmpty()) return;
        String coachName = userRepository.findById(callerId).map(User::getDisplayName).orElse("Your coach");
        notificationService.sendToUsers(List.copyOf(others), title, coachName + bodySuffix, data, "workoutAssigned");
    }

    private static LocalDate monday(LocalDate day) {
        return day.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
    }

    private static ScheduledWorkout newPending(String trainingId, String athleteId, String assignedBy,
                                               LocalDate date, String notes) {
        ScheduledWorkout sw = new ScheduledWorkout();
        sw.setTrainingId(trainingId);
        sw.setAthleteId(athleteId);
        sw.setAssignedBy(assignedBy);
        sw.setScheduledDate(date);
        sw.setNotes(notes);
        sw.setStatus(ScheduleStatus.PENDING);
        return sw;
    }
}
