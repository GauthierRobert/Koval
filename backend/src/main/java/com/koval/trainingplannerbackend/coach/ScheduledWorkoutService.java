package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

@Service
public class ScheduledWorkoutService {

    private final ScheduledWorkoutRepository scheduledWorkoutRepository;

    public ScheduledWorkoutService(ScheduledWorkoutRepository scheduledWorkoutRepository) {
        this.scheduledWorkoutRepository = scheduledWorkoutRepository;
    }

    /**
     * Get an athlete's schedule within a date range.
     */
    public List<ScheduledWorkout> getAthleteSchedule(String athleteId, LocalDate start, LocalDate end) {
        return scheduledWorkoutRepository.findByAthleteIdAndScheduledDateBetween(athleteId, start.minusDays(1),
                end.plusDays(1));
    }

    /**
     * Get all scheduled workouts for an athlete.
     */
    public List<ScheduledWorkout> getAthleteSchedule(String athleteId) {
        return scheduledWorkoutRepository.findByAthleteId(athleteId);
    }

    /**
     * Low-level status write used when a recorded session is linked (works from PENDING or
     * MISSED). User-facing "mark completed" goes through {@link ScheduleService#markCompleted},
     * which also creates the synthetic session when none is linked.
     */
    public ScheduledWorkout markCompleted(String scheduledWorkoutId, Integer tss, Double intensityFactor,
            String sessionId) {
        ScheduledWorkout workout = scheduledWorkoutRepository.findById(scheduledWorkoutId)
                .orElseThrow(() -> new ResourceNotFoundException("Scheduled workout", scheduledWorkoutId));
        return markCompleted(workout, tss, intensityFactor, sessionId);
    }

    /**
     * {@link #markCompleted(String, Integer, Double, String)} on a workout the caller just loaded
     * (the full document: it is saved back whole).
     */
    public ScheduledWorkout markCompleted(ScheduledWorkout workout, Integer tss, Double intensityFactor,
            String sessionId) {
        workout.setStatus(ScheduleStatus.COMPLETED);
        workout.setCompletedAt(LocalDateTime.now());
        if (tss != null)
            workout.setTss(tss);
        if (intensityFactor != null)
            workout.setIntensityFactor(intensityFactor);
        if (sessionId != null)
            workout.setSessionId(sessionId);

        return scheduledWorkoutRepository.save(workout);
    }

    /**
     * Revert a completed scheduled workout back to PENDING, clearing the linked session and metrics.
     * Used when the user undoes an automatic link.
     */
    public ScheduledWorkout revertToPending(String scheduledWorkoutId) {
        ScheduledWorkout workout = scheduledWorkoutRepository.findById(scheduledWorkoutId)
                .orElseThrow(() -> new ResourceNotFoundException("Scheduled workout", scheduledWorkoutId));

        workout.setStatus(ScheduleStatus.PENDING);
        workout.setCompletedAt(null);
        workout.setSessionId(null);
        workout.setTss(null);
        workout.setIntensityFactor(null);
        return scheduledWorkoutRepository.save(workout);
    }

    /**
     * Mark a scheduled workout as skipped.
     */
    public ScheduledWorkout markSkipped(String scheduledWorkoutId) {
        ScheduledWorkout workout = scheduledWorkoutRepository.findById(scheduledWorkoutId)
                .orElseThrow(() -> new ResourceNotFoundException("Scheduled workout", scheduledWorkoutId));

        workout.setStatus(ScheduleStatus.SKIPPED);
        return scheduledWorkoutRepository.save(workout);
    }

    /** Fetch a single scheduled workout by id, throwing if not found. */
    public ScheduledWorkout getScheduledWorkout(String scheduledWorkoutId) {
        return scheduledWorkoutRepository.findById(scheduledWorkoutId)
                .orElseThrow(() -> new ResourceNotFoundException("Scheduled workout", scheduledWorkoutId));
    }

    /** Move a scheduled workout to a different date. */
    public ScheduledWorkout reschedule(String scheduledWorkoutId, LocalDate newDate) {
        ScheduledWorkout workout = getScheduledWorkout(scheduledWorkoutId);
        workout.setScheduledDate(newDate);
        return scheduledWorkoutRepository.save(workout);
    }
}
