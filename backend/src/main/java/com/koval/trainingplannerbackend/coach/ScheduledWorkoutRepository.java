package com.koval.trainingplannerbackend.coach;

import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;

@Repository
public interface ScheduledWorkoutRepository extends MongoRepository<ScheduledWorkout, String> {

    /** Lightweight scan (id + trainingId only) used by the orphan-cleanup job. */
    @Query(value = "{}", fields = "{ 'trainingId': 1 }")
    List<ScheduledWorkout> findAllTrainingRefs();

    List<ScheduledWorkout> findByPlanIdIn(Collection<String> planIds);


    List<ScheduledWorkout> findByAthleteId(String athleteId);

    List<ScheduledWorkout> findByAthleteIdAndScheduledDateBetween(
            String athleteId, LocalDate start, LocalDate end);

    List<ScheduledWorkout> findByAthleteIdAndStatus(String athleteId, ScheduleStatus status);

    List<ScheduledWorkout> findByAssignedBy(String coachId);

    List<ScheduledWorkout> findByTrainingId(String trainingId);

    List<ScheduledWorkout> findByAthleteIdAndScheduledDate(String athleteId, LocalDate date);

    List<ScheduledWorkout> findByPlanId(String planId);

    List<ScheduledWorkout> findByPlanIdAndAthleteId(String planId, String athleteId);

    List<ScheduledWorkout> findByPlanIdInAndAthleteId(Collection<String> planIds, String athleteId);

    /** Exclusive bounds (Mongo $gt/$lt): widen by a day on each side for an inclusive range. */
    List<ScheduledWorkout> findByAthleteIdInAndScheduledDateBetween(
            Collection<String> athleteIds, LocalDate start, LocalDate end);

    List<ScheduledWorkout> findByScheduledDateAndStatus(LocalDate scheduledDate, ScheduleStatus status);

    // Plan schedule cleanup: only the id and athlete of the matching workouts are needed
    // (to delete them and publish one cancellation per athlete). Never save these.

    @Query(fields = "{ 'athleteId': 1 }")
    List<ScheduledWorkout> findIdsByPlanIdAndStatus(String planId, ScheduleStatus status);

    @Query(fields = "{ 'athleteId': 1 }")
    List<ScheduledWorkout> findIdsByPlanIdAndStatusAndScheduledDateGreaterThanEqual(
            String planId, ScheduleStatus status, LocalDate from);

    @Query(fields = "{ 'athleteId': 1 }")
    List<ScheduledWorkout> findIdsByPlanIdAndStatusAndScheduledDateGreaterThan(
            String planId, ScheduleStatus status, LocalDate after);
}
