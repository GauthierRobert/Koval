package com.koval.trainingplannerbackend.goal;

import com.koval.trainingplannerbackend.race.Race;

import java.time.LocalDate;
import java.time.LocalDateTime;

/**
 * A goal as the API returns it.
 *
 * @param targetDate the goal's own date, set when no race is linked
 * @param date       the effective date ({@code YYYY-MM-DD}): the linked race's scheduledDate,
 *                   else {@code targetDate}; null when the goal has neither
 */
public record RaceGoalResponse(
        String id,
        String athleteId,
        String title,
        String sport,
        String priority,
        String distance,
        String location,
        String notes,
        String targetTime,
        LocalDateTime createdAt,
        String raceId,
        Race race,
        String linkedSessionId,
        LocalDate targetDate,
        String date) {

    public static RaceGoalResponse from(RaceGoal goal, Race race) {
        return from(goal, race, null);
    }

    /** Id of the completed session the athlete classified as this race's effort, or null if none. */
    public static RaceGoalResponse from(RaceGoal goal, Race race, String linkedSessionId) {
        return new RaceGoalResponse(
                goal.getId(), goal.getAthleteId(), goal.getTitle(), goal.getSport(),
                goal.getPriority(), goal.getDistance(), goal.getLocation(),
                goal.getNotes(), goal.getTargetTime(), goal.getCreatedAt(), goal.getRaceId(), race,
                linkedSessionId, goal.getTargetDate(), effectiveDate(race, goal.getTargetDate()));
    }

    /** The linked race's scheduledDate when it has one, else the goal's own target date. */
    static String effectiveDate(Race race, LocalDate targetDate) {
        if (race != null && race.getScheduledDate() != null && !race.getScheduledDate().isBlank()) {
            return race.getScheduledDate();
        }
        return targetDate != null ? targetDate.toString() : null;
    }

    /** Effective date of the goal (race date, else target date); kept under its historical name. */
    public String raceDate() {
        return date;
    }
}
