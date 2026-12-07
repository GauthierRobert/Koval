package com.koval.trainingplannerbackend.plan;

import com.koval.trainingplannerbackend.coach.CoachService;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.notification.NotificationService;
import com.koval.trainingplannerbackend.training.TrainingAccessService;
import com.koval.trainingplannerbackend.training.TrainingRepository;
import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.received.ReceivedTrainingOrigin;
import com.koval.trainingplannerbackend.training.received.ReceivedTrainingService;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Optional;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;

/**
 * Lifecycle for training plans: create, update, activate/pause/resume/complete,
 * clone, delete, and populate.
 *
 * <p>Read-only progress and analytics live in {@link PlanAnalyticsService}.
 * Schedule generation/sync lives in {@link PlanScheduleSyncService}.
 */
@Service
public class TrainingPlanService {

    private final TrainingPlanRepository planRepository;
    private final TrainingRepository trainingRepository;
    private final NotificationService notificationService;
    private final ReceivedTrainingService receivedTrainingService;
    private final PlanScheduleSyncService scheduleSyncService;
    private final CoachService coachService;
    private final TrainingAccessService trainingAccessService;

    public TrainingPlanService(TrainingPlanRepository planRepository,
                               TrainingRepository trainingRepository,
                               NotificationService notificationService,
                               ReceivedTrainingService receivedTrainingService,
                               PlanScheduleSyncService scheduleSyncService,
                               CoachService coachService,
                               TrainingAccessService trainingAccessService) {
        this.coachService = coachService;
        this.trainingAccessService = trainingAccessService;
        this.planRepository = planRepository;
        this.trainingRepository = trainingRepository;
        this.notificationService = notificationService;
        this.receivedTrainingService = receivedTrainingService;
        this.scheduleSyncService = scheduleSyncService;
    }

    public TrainingPlan createPlan(TrainingPlan plan, String userId) {
        return createPlan(plan, userId, Map.of());
    }

    /** {@code loadedTrainings}: trainings already fetched by the caller, reused for the checks. */
    private TrainingPlan createPlan(TrainingPlan plan, String userId, Map<String, Training> loadedTrainings) {
        // Never honour a client-supplied id on create: save() would overwrite that document.
        plan.setId(null);
        plan.setCreatedBy(userId);
        plan.setStatus(PlanStatus.DRAFT);
        plan.setCreatedAt(LocalDateTime.now());
        plan.setActivatedAt(null);
        if (plan.getWeeks() == null) plan.setWeeks(new ArrayList<>());
        if (plan.getAthleteIds() == null) plan.setAthleteIds(new ArrayList<>());
        // Scheduled-workout ids are written by activation only.
        plan.getWeeks().forEach(w -> w.getDays().forEach(d -> d.setScheduledWorkoutIds(new ArrayList<>())));
        verifyAssignableAthletes(plan.getAthleteIds(), List.of(), userId);
        verifyReadableTrainings(TrainingPlanPopulated.collectTrainingIds(plan), userId, true, loadedTrainings);
        return planRepository.save(plan);
    }

    public TrainingPlan getPlan(String planId) {
        return planRepository.findById(planId)
                .orElseThrow(() -> new ResourceNotFoundException("TrainingPlan", planId));
    }

    /**
     * Load a plan the caller may read: its creator or one of the athletes it is assigned to.
     *
     * @throws ForbiddenOperationException otherwise
     */
    public TrainingPlan getPlanForUser(String planId, String userId) {
        TrainingPlan plan = getPlan(planId);
        boolean owner = userId.equals(plan.getCreatedBy());
        boolean assigned = plan.getAthleteIds() != null && plan.getAthleteIds().contains(userId);
        if (!owner && !assigned) {
            throw new ForbiddenOperationException("You do not have access to this training plan");
        }
        return plan;
    }

    public List<TrainingPlan> listPlans(String userId) {
        List<TrainingPlan> created = planRepository.findByCreatedByOrderByCreatedAtDesc(userId);
        List<TrainingPlan> assigned = planRepository.findByAthleteIdsContaining(userId);
        // 'created' wins on conflict (keeps the earlier, more authoritative copy).
        return Stream.concat(created.stream(), assigned.stream())
                .collect(Collectors.toMap(TrainingPlan::getId, p -> p, (first, second) -> first, LinkedHashMap::new))
                .values().stream().toList();
    }

    /**
     * The user's ACTIVE plan — one they created, else one assigned to them — queried by status
     * instead of loading every plan (with all weeks and days) to filter in memory.
     *
     * <p>Header only: id, title, status, start date and duration ({@link TrainingPlanRepository#ACTIVE_PLAN_HEADER});
     * weeks are not loaded. Never save the returned plan.
     */
    public Optional<TrainingPlan> findActivePlan(String userId) {
        return planRepository.findHeadersByCreatedByAndStatus(userId, PlanStatus.ACTIVE).stream()
                .findFirst()
                .or(() -> planRepository.findHeadersByAthleteIdsContainingAndStatus(userId, PlanStatus.ACTIVE).stream()
                        .findFirst());
    }

    public List<TrainingPlan> listPlansByAthlete(String athleteId) {
        return planRepository.findByAthleteIdsContaining(athleteId);
    }

    @Transactional
    public TrainingPlan updatePlan(String planId, TrainingPlan updates, String userId) {
        TrainingPlan existing = getPlan(planId);
        verifyOwnership(existing, userId);

        boolean weeksChanged = updates.getWeeks() != null && !updates.getWeeks().isEmpty();

        if (updates.getTitle() != null) existing.setTitle(updates.getTitle());
        if (updates.getDescription() != null) existing.setDescription(updates.getDescription());
        if (updates.getSportType() != null) existing.setSportType(updates.getSportType());
        if (updates.getStartDate() != null) existing.setStartDate(updates.getStartDate());
        if (updates.getDurationWeeks() > 0) existing.setDurationWeeks(updates.getDurationWeeks());
        if (weeksChanged) {
            // Only ids new to the plan are checked, so legacy entries don't block unrelated edits.
            List<String> previousIds = TrainingPlanPopulated.collectTrainingIds(existing);
            List<String> addedIds = TrainingPlanPopulated.collectTrainingIds(updates).stream()
                    .filter(id -> !previousIds.contains(id))
                    .toList();
            verifyReadableTrainings(addedIds, userId);
            existing.setWeeks(updates.getWeeks());
        }
        if (updates.getGoalRaceId() != null) existing.setGoalRaceId(updates.getGoalRaceId());
        if (updates.getTargetFtp() != null) existing.setTargetFtp(updates.getTargetFtp());
        if (updates.getAthleteIds() != null) {
            verifyAssignableAthletes(updates.getAthleteIds(), existing.getAthleteIds(), userId);
            existing.setAthleteIds(updates.getAthleteIds());
        }

        // For active plans, propagate day-level edits to the calendar by
        // rebuilding future PENDING scheduled workouts from the new structure.
        if (weeksChanged && existing.getStatus() == PlanStatus.ACTIVE && existing.getStartDate() != null) {
            scheduleSyncService.syncFutureScheduledWorkouts(existing, userId);
        }

        return planRepository.save(existing);
    }

    public TrainingPlan activatePlan(String planId, String userId, LocalDate startDate) {
        return activatePlan(planId, userId, startDate, null);
    }

    /**
     * Activates a plan, creating scheduled workouts in the calendar.
     * If {@code startDate} is provided, it overrides any existing start date on the plan,
     * enabling plans to be reused as templates with different start dates.
     * If {@code newAthleteIds} is provided and non-empty, it replaces the plan's athleteIds.
     */
    @Transactional
    public TrainingPlan activatePlan(String planId, String userId, LocalDate startDate, List<String> newAthleteIds) {
        TrainingPlan plan = getPlan(planId);
        verifyOwnership(plan, userId);

        if (plan.getStatus() != PlanStatus.DRAFT && plan.getStatus() != PlanStatus.PAUSED) {
            throw new ForbiddenOperationException("Plan must be in DRAFT or PAUSED status to activate");
        }

        if (startDate != null) {
            plan.setStartDate(startDate);
        }
        if (newAthleteIds != null && !newAthleteIds.isEmpty()) {
            verifyAssignableAthletes(newAthleteIds, plan.getAthleteIds(), userId);
            plan.setAthleteIds(newAthleteIds);
        }
        if (plan.getStartDate() == null) {
            throw new ForbiddenOperationException("A start date is required to activate the plan");
        }

        List<String> targetAthleteIds = plan.getAthleteIds().isEmpty()
                ? List.of(userId)
                : plan.getAthleteIds();

        // Activation pushes every referenced workout to the athletes' calendars and devices:
        // the plan owner must be able to read each of them. Trainings deleted since the plan was
        // built are tolerated (they were already handled that way before this check).
        // One block-free load serves the access check, the schedule (estimated TSS / IF) and the
        // received trainings below.
        Map<String, Training> trainingById = scheduleSyncService.fetchTrainingsForPlan(plan);
        verifyReadableTrainings(TrainingPlanPopulated.collectTrainingIds(plan), userId, false, trainingById);
        scheduleSyncService.buildAndPersistScheduledWorkouts(plan, targetAthleteIds, userId, LocalDate.now(), trainingById);

        plan.setStatus(PlanStatus.ACTIVE);
        plan.setActivatedAt(LocalDateTime.now());
        TrainingPlan savedPlan = planRepository.save(plan);

        if (!plan.getAthleteIds().isEmpty()) {
            receivedTrainingService.createReceivedTrainingsForAll(List.copyOf(trainingById.keySet()),
                    plan.getAthleteIds(), userId, ReceivedTrainingOrigin.PLAN, planId, plan.getTitle());

            notificationService.sendToUsers(
                    plan.getAthleteIds(),
                    "New Training Plan",
                    "You've been assigned: " + plan.getTitle(),
                    Map.of("type", "PLAN_ACTIVATED", "planId", planId));
        }

        return savedPlan;
    }

    @Transactional
    public TrainingPlan pausePlan(String planId, String userId) {
        TrainingPlan plan = getPlan(planId);
        verifyOwnership(plan, userId);

        if (plan.getStatus() != PlanStatus.ACTIVE) {
            throw new ForbiddenOperationException("Only active plans can be paused");
        }

        scheduleSyncService.cancelFuturePendingForPlan(plan);

        plan.setStatus(PlanStatus.PAUSED);
        return planRepository.save(plan);
    }

    @Transactional
    public TrainingPlan completePlan(String planId, String userId) {
        TrainingPlan plan = getPlan(planId);
        verifyOwnership(plan, userId);

        if (plan.getStatus() != PlanStatus.ACTIVE) {
            throw new ForbiddenOperationException("Only active plans can be completed");
        }

        plan.setStatus(PlanStatus.COMPLETED);
        return planRepository.save(plan);
    }

    /**
     * Resume a paused plan back to ACTIVE without recreating any scheduled workouts.
     * Use {@link #activatePlan(String, String, java.time.LocalDate)} if you also need
     * to repopulate the calendar with future days.
     */
    @Transactional
    public TrainingPlan resumePlan(String planId, String userId) {
        TrainingPlan plan = getPlan(planId);
        verifyOwnership(plan, userId);
        if (plan.getStatus() != PlanStatus.PAUSED) {
            throw new ForbiddenOperationException("Only paused plans can be resumed");
        }
        plan.setStatus(PlanStatus.ACTIVE);
        return planRepository.save(plan);
    }

    /**
     * Clone an existing plan as a new DRAFT, copying its title, weeks structure and
     * sport but giving it a new title and clearing activation state. Useful for
     * reusing a plan as a template.
     */
    @Transactional
    public TrainingPlan clonePlan(String planId, String newTitle, LocalDate newStartDate, String userId) {
        TrainingPlan source = getPlanForUser(planId, userId);
        TrainingPlan copy = new TrainingPlan();
        copy.setTitle(newTitle != null && !newTitle.isBlank() ? newTitle : source.getTitle() + " (copy)");
        copy.setDescription(source.getDescription());
        copy.setSportType(source.getSportType());
        copy.setStartDate(newStartDate);
        copy.setDurationWeeks(source.getDurationWeeks());
        copy.setTargetFtp(source.getTargetFtp());
        copy.setGoalRaceId(source.getGoalRaceId());
        List<String> sourceTrainingIds = TrainingPlanPopulated.collectTrainingIds(source);
        // Loaded once (without blocks): filtered here, then reused by createPlan's access check.
        Map<String, Training> sourceTrainings = scheduleSyncService.fetchTrainingSummaries(sourceTrainingIds);
        Set<String> readableTrainingIds = sourceTrainingIds.isEmpty()
                ? Set.of()
                : trainingAccessService.canReadAll(userId, sourceTrainings.values());

        List<PlanWeek> weeksCopy = new ArrayList<>();
        for (PlanWeek w : source.getWeeks()) {
            PlanWeek wc = new PlanWeek();
            wc.setWeekNumber(w.getWeekNumber());
            wc.setLabel(w.getLabel());
            wc.setTargetTss(w.getTargetTss());
            List<PlanDay> daysCopy = new ArrayList<>();
            for (PlanDay d : w.getDays()) {
                PlanDay dc = new PlanDay();
                dc.setDayOfWeek(d.getDayOfWeek());
                // Keep only workouts the cloner can read (an assigned athlete may clone a plan
                // that references trainings they never received).
                dc.setTrainingIds(new ArrayList<>(d.getTrainingIds().stream()
                        .filter(id -> readableTrainingIds.contains(id))
                        .toList()));
                dc.setNotes(d.getNotes());
                daysCopy.add(dc);
            }
            wc.setDays(daysCopy);
            weeksCopy.add(wc);
        }
        copy.setWeeks(weeksCopy);
        return createPlan(copy, userId, sourceTrainings);
    }

    public void deletePlan(String planId, String userId) {
        TrainingPlan plan = getPlan(planId);
        verifyOwnership(plan, userId);

        if (plan.getStatus() == PlanStatus.ACTIVE) {
            scheduleSyncService.deletePendingForPlan(planId);
        }

        planRepository.deleteById(planId);
    }

    /**
     * Returns a populated view of the plan with Training objects resolved from their IDs.
     */
    public TrainingPlanPopulated populatePlan(String planId, String userId) {
        TrainingPlan plan = getPlanForUser(planId, userId);
        List<String> trainingIds = TrainingPlanPopulated.collectTrainingIds(plan);

        // Resolve only trainings the plan's owner may read: a plan that references a foreign
        // trainingId must not expose that workout to whoever can view the plan.
        String ownerId = plan.getCreatedBy();
        Map<String, Training> trainingsById = StreamSupport
                .stream(trainingRepository.findAllById(trainingIds).spliterator(), false)
                .filter(t -> trainingAccessService.canRead(ownerId, t))
                .collect(Collectors.toMap(Training::getId, t -> t, (a, b) -> a));

        return TrainingPlanPopulated.from(plan, trainingsById);
    }

    /**
     * Every trainingId in a plan comes from the client; the caller must be able to read each one.
     *
     * @throws ResourceNotFoundException if a training does not exist
     * @throws org.springframework.security.access.AccessDeniedException if one is not readable
     */
    private void verifyReadableTrainings(List<String> trainingIds, String userId) {
        verifyReadableTrainings(trainingIds, userId, true, Map.of());
    }

    /**
     * Checks each distinct id in order; the first missing (when {@code requireExisting}) or
     * unreadable one throws. Trainings found in {@code loaded} are not fetched again; the others
     * are loaded without their blocks (the check reads the creator and clubs only).
     */
    private void verifyReadableTrainings(List<String> trainingIds, String userId, boolean requireExisting,
                                         Map<String, Training> loaded) {
        if (trainingIds.isEmpty()) return;
        List<String> distinct = trainingIds.stream().filter(Objects::nonNull).distinct().toList();
        Map<String, Training> found = new HashMap<>();
        List<String> missing = new ArrayList<>();
        for (String id : distinct) {
            Training training = loaded.get(id);
            if (training != null) found.put(id, training);
            else missing.add(id);
        }
        if (!missing.isEmpty()) {
            trainingRepository.findSummariesByIdIn(missing).forEach(t -> found.putIfAbsent(t.getId(), t));
        }
        Set<String> readable = trainingAccessService.canReadAll(userId, found.values());
        for (String id : distinct) {
            Training training = found.get(id);
            if (training == null) {
                if (requireExisting) throw new ResourceNotFoundException("Training", id);
                continue;
            }
            if (!readable.contains(id)) {
                // Same exception (and message) as TrainingAccessService.verifyAccess.
                throw new AccessDeniedException("You do not have access to this training");
            }
        }
    }

    private void verifyOwnership(TrainingPlan plan, String userId) {
        if (!userId.equals(plan.getCreatedBy())) {
            throw new ForbiddenOperationException("You do not own this training plan");
        }
    }

    /**
     * A plan's athletes receive scheduled workouts and notifications on activation, so newly added
     * athletes must be the caller themself or athletes the caller coaches.
     */
    private void verifyAssignableAthletes(List<String> requested, List<String> current, String userId) {
        List<String> toCheck = requested.stream()
                .filter(id -> id != null && !id.equals(userId))
                .filter(id -> current == null || !current.contains(id))
                .toList();
        if (toCheck.isEmpty()) return;
        // One batched coach check, then the first refused athlete (in request order) throws.
        Set<String> coached = coachService.coachedAmong(userId, toCheck);
        for (String athleteId : toCheck) {
            if (!coached.contains(athleteId)) {
                throw new ForbiddenOperationException("Athlete " + athleteId + " is not coached by you");
            }
        }
    }
}
