package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.club.session.ClubTrainingSession;
import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.model.TrainingType;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Optional;

/**
 * Response DTO that enriches ScheduledWorkout with training metadata.
 */
public record ScheduledWorkoutResponse(
        String id,
        String trainingId,
        String athleteId,
        String assignedBy,
        LocalDate scheduledDate,
        ScheduleStatus status,
        String notes,
        Integer tss,
        Double intensityFactor,
        LocalDateTime completedAt,
        LocalDateTime createdAt,
        // Enriched fields
        String trainingTitle,
        TrainingType trainingType,
        Integer totalDurationSeconds,
        SportType sportType,
        String sessionId,
        boolean isClubSession,
        String clubName,
        String clubGroupName,
        // Plan context fields
        String planId,
        String planTitle,
        Integer weekNumber,
        String weekLabel,
        // Planned distance of the training, in meters (null when unknown)
        Integer estimatedDistance,
        // Athlete feedback (null until the athlete gives some)
        WorkoutFeedback feedback) {

    public static ScheduledWorkoutResponse from(ScheduledWorkout sw, String trainingTitle, TrainingType trainingType,
            Integer totalDurationSeconds, SportType sportType, Integer estimatedTss, Double estimatedIf,
            String planId, String planTitle, Integer weekNumber, String weekLabel) {
        return from(sw, trainingTitle, trainingType, totalDurationSeconds, sportType, estimatedTss, estimatedIf,
                planId, planTitle, weekNumber, weekLabel, null);
    }

    public static ScheduledWorkoutResponse from(ScheduledWorkout sw, String trainingTitle, TrainingType trainingType,
            Integer totalDurationSeconds, SportType sportType, Integer estimatedTss, Double estimatedIf,
            String planId, String planTitle, Integer weekNumber, String weekLabel, Integer estimatedDistance) {
        return new ScheduledWorkoutResponse(
                sw.getId(),
                sw.getTrainingId(),
                sw.getAthleteId(),
                sw.getAssignedBy(),
                sw.getScheduledDate(),
                sw.getStatus(),
                sw.getNotes(),
                Optional.ofNullable(sw.getTss()).orElse(estimatedTss),
                Optional.ofNullable(sw.getIntensityFactor()).orElse(estimatedIf),
                sw.getCompletedAt(),
                sw.getCreatedAt(),
                trainingTitle,
                trainingType,
                totalDurationSeconds,
                sportType,
                sw.getSessionId(),
                false, null, null,
                planId, planTitle, weekNumber, weekLabel, estimatedDistance,
                sw.getFeedback());
    }

    public static ScheduledWorkoutResponse fromClubSession(
            ClubTrainingSession session, String clubName, String clubGroupName,
            Training linkedTraining) {
        String title;
        Integer tss = null;
        Double intensityFactor = null;
        Integer duration;
        SportType sport;
        TrainingType trainingType = null;
        Integer distance = null;

        if (linkedTraining != null) {
            title = linkedTraining.getTitle();
            tss = linkedTraining.getEstimatedTss();
            intensityFactor = linkedTraining.getEstimatedIf();
            duration = linkedTraining.getEstimatedDurationSeconds();
            sport = linkedTraining.getSportType();
            trainingType = linkedTraining.getTrainingType();
            distance = linkedTraining.getEstimatedDistance();
        } else {
            title = session.getTitle();
            duration = Optional.ofNullable(session.getDurationMinutes()).map(m -> m * 60).orElse(null);
            sport = SportType.fromStringOrNull(session.getSport());
        }

        return new ScheduledWorkoutResponse(
                session.getId(),
                session.getLinkedTrainingId(),
                null,
                session.getResponsibleCoachId(),
                Optional.ofNullable(session.getScheduledAt()).map(LocalDateTime::toLocalDate).orElse(null),
                ScheduleStatus.PENDING,
                session.getDescription(),
                tss,
                intensityFactor,
                null,
                session.getCreatedAt(),
                title,
                trainingType,
                duration,
                sport,
                null,
                true, clubName, clubGroupName,
                null, null, null, null, distance,
                null);
    }

}
