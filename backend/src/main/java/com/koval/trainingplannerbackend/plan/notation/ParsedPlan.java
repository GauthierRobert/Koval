package com.koval.trainingplannerbackend.plan.notation;

import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.notation.NotationLineError;
import com.koval.trainingplannerbackend.training.notation.WorkoutDraft;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * A plan read from plan notation, before anything is saved.
 *
 * @param workouts    workouts to create, by key: {@code @alias} for a library entry of the text,
 *                    {@code #n} for an inline workout (identical inline workouts share one key)
 * @param libraryRefs existing library workouts referenced with {@code lib:"Title"}, by key
 * @param weeks       defined weeks in order; numbers may have gaps (empty weeks)
 */
public record ParsedPlan(String title, SportType sport, LocalDate startDate, String description,
                         Map<String, WorkoutDraft> workouts, Map<String, LibraryRef> libraryRefs,
                         List<Week> weeks, int durationWeeks, List<NotationLineError> errors) {

    public boolean valid() {
        return errors.isEmpty();
    }

    /** A {@code lib:"Title"} reference; {@code key} is {@code lib:} plus the lower-cased title. */
    public record LibraryRef(int line, String key, String title) {
    }

    public record Week(int weekNumber, String label, Integer targetTss, List<Day> days) {
    }

    /** One day of a week: the workout keys in order (several per day are allowed) and notes. */
    public record Day(DayOfWeek dayOfWeek, List<String> workoutKeys, String notes) {
    }
}
