package com.koval.trainingplannerbackend.training.history;

import com.koval.trainingplannerbackend.coach.ScheduledWorkout;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutRepository;
import com.koval.trainingplannerbackend.training.TrainingRepository;
import com.koval.trainingplannerbackend.training.model.CyclingTraining;
import com.koval.trainingplannerbackend.training.model.Training;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** The automatic plan alignment set on save, without any human rating. */
class AlignmentAutoScorerTest {

    private final ScheduledWorkoutRepository scheduledWorkouts = mock(ScheduledWorkoutRepository.class);
    private final TrainingRepository trainings = mock(TrainingRepository.class);
    private AlignmentAutoScorer scorer;

    @BeforeEach
    @SuppressWarnings("unchecked")
    void setUp() {
        ObjectProvider<ScheduledWorkoutRepository> swProvider = mock(ObjectProvider.class);
        ObjectProvider<TrainingRepository> trProvider = mock(ObjectProvider.class);
        when(swProvider.getObject()).thenReturn(scheduledWorkouts);
        when(trProvider.getObject()).thenReturn(trainings);
        scorer = new AlignmentAutoScorer(swProvider, trProvider, new AlignmentEstimator());

        ScheduledWorkout sw = new ScheduledWorkout();
        sw.setId("sw1");
        sw.setTrainingId("t1");
        when(scheduledWorkouts.findById("sw1")).thenReturn(Optional.of(sw));
        Training planned = new CyclingTraining();
        planned.setEstimatedTss(100);
        planned.setEstimatedIf(0.80);
        planned.setEstimatedDurationSeconds(3600);
        when(trainings.findSummariesByIdIn(anyCollection())).thenReturn(List.of(planned));
    }

    private static CompletedSession linkedSession(double tss) {
        CompletedSession s = new CompletedSession();
        s.setScheduledWorkoutId("sw1");
        s.setTss(tss);
        s.setIntensityFactor(0.80);
        s.setTotalDurationSeconds(3600);
        return s;
    }

    @Test
    void linkedSession_getsTheAutomaticScore_asItsEffectiveScore() {
        CompletedSession session = linkedSession(100.0);

        scorer.apply(session);

        assertThat(session.getAlignmentScore().getAutoScore()).isEqualTo(100);
        assertThat(session.getAlignmentScore().effectiveScore()).isEqualTo(100);
    }

    @Test
    void humanRatings_overrideTheAutomaticScore_andAreKept() {
        CompletedSession session = linkedSession(60.0);
        AlignmentScore rated = new AlignmentScore();
        rated.setAthleteScore(95);
        session.setAlignmentScore(rated);

        scorer.apply(session);

        assertThat(rated.getAutoScore()).isLessThan(100);
        assertThat(rated.getAthleteScore()).isEqualTo(95);
        assertThat(rated.effectiveScore()).isEqualTo(95);
    }

    @Test
    void unlinkedSession_hasNoAutomaticScore() {
        CompletedSession session = linkedSession(100.0);
        scorer.apply(session);
        session.setScheduledWorkoutId(null);

        scorer.apply(session);

        assertThat(session.getAlignmentScore().getAutoScore()).isNull();
        assertThat(session.getAlignmentScore().effectiveScore()).isNull();
    }

    @Test
    void nothingToCompare_leavesTheScoreUnset() {
        when(scheduledWorkouts.findById("sw1")).thenReturn(Optional.empty());
        CompletedSession session = new CompletedSession();
        session.setScheduledWorkoutId("sw1");

        scorer.apply(session);

        assertThat(session.getAlignmentScore()).isNull();
    }
}
