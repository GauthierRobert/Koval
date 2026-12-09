package com.koval.trainingplannerbackend.training.history;

import com.koval.trainingplannerbackend.coach.ScheduledWorkout;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutRepository;
import com.koval.trainingplannerbackend.training.TrainingRepository;
import com.koval.trainingplannerbackend.training.model.Training;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Computes the automatic plan alignment of a session linked to a scheduled workout: the
 * {@link AlignmentEstimator} score against the planned workout, with no human validation. Stored as
 * {@link AlignmentScore#getAutoScore()}; athlete and coach ratings only override it.
 *
 * <p>The repositories are resolved lazily: this bean is used by a Mongo entity callback, which the
 * Mongo template itself creates.
 */
@Component
public class AlignmentAutoScorer {

    private final ObjectProvider<ScheduledWorkoutRepository> scheduledWorkoutRepository;
    private final ObjectProvider<TrainingRepository> trainingRepository;
    private final AlignmentEstimator estimator;

    public AlignmentAutoScorer(ObjectProvider<ScheduledWorkoutRepository> scheduledWorkoutRepository,
                               ObjectProvider<TrainingRepository> trainingRepository,
                               AlignmentEstimator estimator) {
        this.scheduledWorkoutRepository = scheduledWorkoutRepository;
        this.trainingRepository = trainingRepository;
        this.estimator = estimator;
    }

    /**
     * The automatic alignment of {@code session}, as a percentage; null when it is not linked to a
     * scheduled workout or when neither the plan nor the session give anything to compare.
     */
    public Integer score(CompletedSession session) {
        if (session.getScheduledWorkoutId() == null) return null;
        AlignmentEstimator.AlignmentEstimate estimate = estimator.estimate(session, plannedTraining(session));
        return estimate.factors().isEmpty() ? null : estimate.score();
    }

    /** Sets or clears the automatic score on {@code session}, without touching the human ratings. */
    public void apply(CompletedSession session) {
        Integer auto = score(session);
        AlignmentScore alignment = session.getAlignmentScore();
        if (alignment == null) {
            if (auto == null) return;
            alignment = new AlignmentScore();
            session.setAlignmentScore(alignment);
        }
        alignment.setAutoScore(auto);
    }

    /** The planned workout's estimates (no blocks), or null when the schedule or workout is gone. */
    private Training plannedTraining(CompletedSession session) {
        String trainingId = scheduledWorkoutRepository.getObject().findById(session.getScheduledWorkoutId())
                .map(ScheduledWorkout::getTrainingId)
                .orElse(null);
        if (trainingId == null) return null;
        return trainingRepository.getObject().findSummariesByIdIn(List.of(trainingId)).stream()
                .findFirst().orElse(null);
    }
}
