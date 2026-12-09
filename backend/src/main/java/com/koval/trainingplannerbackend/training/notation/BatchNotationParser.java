package com.koval.trainingplannerbackend.training.notation;

import java.util.ArrayList;
import java.util.List;

/**
 * Reads a batch of workouts, one per line: {@code SPORT | [Title |] [TYPE |] notation [| desc: text]}.
 * Blank lines and lines starting with {@code #} are ignored. Every line is checked, so all errors
 * come back at once.
 */
public final class BatchNotationParser {

    public static final int MAX_WORKOUTS = 200;

    private BatchNotationParser() {
    }

    public record Result(List<WorkoutDraft> drafts, List<NotationLineError> errors) {
        public boolean valid() {
            return errors.isEmpty() && !drafts.isEmpty();
        }
    }

    public static Result parse(String text, NotationThresholds thresholds) {
        List<WorkoutDraft> drafts = new ArrayList<>();
        List<NotationLineError> errors = new ArrayList<>();
        String[] lines = text == null ? new String[0] : NotationText.normalize(text).split("\n", -1);
        for (int i = 0; i < lines.length; i++) {
            String line = lines[i].trim();
            if (line.isEmpty() || line.startsWith("#")) continue;
            try {
                drafts.add(WorkoutSpecParser.parse(line, i + 1, null, thresholds));
            } catch (WorkoutNotationException e) {
                errors.add(new NotationLineError(i + 1, e.getMessage()));
            }
        }
        if (drafts.isEmpty() && errors.isEmpty()) {
            errors.add(new NotationLineError(0, "Write at least one workout line"));
        }
        if (drafts.size() > MAX_WORKOUTS) {
            errors.add(new NotationLineError(0, "At most " + MAX_WORKOUTS + " workouts per import"));
        }
        return new Result(drafts, errors);
    }
}
