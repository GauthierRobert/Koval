package com.koval.trainingplannerbackend.training.notation;

import com.koval.trainingplannerbackend.training.model.BrickTraining;
import com.koval.trainingplannerbackend.training.model.CyclingTraining;
import com.koval.trainingplannerbackend.training.model.RunningTraining;
import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.model.SwimmingTraining;
import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.model.TrainingType;
import com.koval.trainingplannerbackend.training.model.WorkoutElement;

import java.util.ArrayList;
import java.util.List;

/**
 * One workout read from a notation line, before it is saved.
 *
 * @param line     1-based line number in the source text (0 when not from a multi-line text)
 * @param notation the workout notation as written
 */
public record WorkoutDraft(int line, SportType sport, String title, TrainingType trainingType,
                           String description, String notation, List<WorkoutElement> blocks) {

    /** A new, unsaved {@link Training} of the draft's sport. */
    public Training toTraining() {
        Training t = switch (sport) {
            case CYCLING -> new CyclingTraining();
            case RUNNING -> new RunningTraining();
            case SWIMMING -> new SwimmingTraining();
            case BRICK -> new BrickTraining();
        };
        t.setTitle(title);
        t.setDescription(description);
        t.setTrainingType(trainingType);
        t.setBlocks(new ArrayList<>(blocks));
        return t;
    }

    /** Identity of an inline workout: identical lines in one plan become a single training. */
    public String dedupKey() {
        return sport + "|" + title + "|" + trainingType + "|" + notation.replaceAll("\\s+", "");
    }
}
