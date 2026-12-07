package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Set;

/**
 * Authorization guard for scheduled workouts and athlete-scoped schedule reads.
 *
 * <p>A caller may act on a scheduled workout when they are the athlete it belongs to, the user who
 * assigned it, or a coach of that athlete (via training groups or a club they manage).
 */
@Service
public class ScheduledWorkoutAccessService {

    private final ScheduledWorkoutRepository scheduledWorkoutRepository;
    private final CoachService coachService;

    public ScheduledWorkoutAccessService(ScheduledWorkoutRepository scheduledWorkoutRepository,
                                         CoachService coachService) {
        this.scheduledWorkoutRepository = scheduledWorkoutRepository;
        this.coachService = coachService;
    }

    /**
     * Require that {@code callerId} is the athlete themself or one of their coaches.
     *
     * @throws ForbiddenOperationException otherwise
     */
    public void requireAthleteAccess(String callerId, String athleteId) {
        if (callerId != null && callerId.equals(athleteId)) return;
        if (athleteId != null && coachService.isCoachOfAthlete(callerId, athleteId)) return;
        throw new ForbiddenOperationException("Not authorized to access this athlete's schedule");
    }

    /**
     * {@link #requireAthleteAccess} for each athlete, in order (the first one refused throws),
     * with the coach relationships checked in one batch.
     *
     * @throws ForbiddenOperationException at the first athlete the caller may not access
     */
    public void requireAthleteAccessAll(String callerId, List<String> athleteIds) {
        List<String> others = athleteIds.stream()
                .filter(id -> id != null && !id.equals(callerId))
                .toList();
        Set<String> coached = others.isEmpty() ? Set.of() : coachService.coachedAmong(callerId, others);
        for (String athleteId : athleteIds) {
            if (callerId != null && callerId.equals(athleteId)) continue;
            if (athleteId != null && coached.contains(athleteId)) continue;
            throw new ForbiddenOperationException("Not authorized to access this athlete's schedule");
        }
    }

    /**
     * Load a scheduled workout and verify the caller may act on it.
     *
     * @throws ResourceNotFoundException   if the scheduled workout does not exist
     * @throws ForbiddenOperationException if the caller is not its athlete, assigner or coach
     */
    public ScheduledWorkout requireAccessible(String callerId, String scheduledWorkoutId) {
        ScheduledWorkout workout = scheduledWorkoutRepository.findById(scheduledWorkoutId)
                .orElseThrow(() -> new ResourceNotFoundException("Scheduled workout", scheduledWorkoutId));
        if (callerId != null && callerId.equals(workout.getAssignedBy())) return workout;
        requireAthleteAccess(callerId, workout.getAthleteId());
        return workout;
    }
}
