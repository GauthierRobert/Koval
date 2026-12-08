package com.koval.trainingplannerbackend.plan.ai;

import com.koval.trainingplannerbackend.goal.RaceGoalResponse;
import com.koval.trainingplannerbackend.training.notation.NotationThresholds;
import org.springframework.core.io.ClassPathResource;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;

/**
 * The prompts of "Generate a plan with AI". The system prompt is the plan-from-text prompt users copy
 * into any assistant ({@code prompts/koval-plan-prompt.md}, checked identical by
 * {@code NotationDocsTest}) followed by the one-shot generation rules; the user message lays out the
 * questionnaire answers and the athlete's reference values.
 */
final class PlanGenerationPrompts {

    private static final Map<String, String> SPORTS = Map.of(
            "CYCLING", "Cycling (plan sport BIKE)",
            "RUNNING", "Running (plan sport RUN)",
            "SWIMMING", "Swimming (plan sport SWIM)",
            "TRIATHLON", "Triathlon (plan sport BRICK: swim, bike and run workouts)");

    private static final Map<String, String> GOALS = Map.of(
            "RACE", "Prepare a race",
            "FITNESS", "Raise fitness: FTP / threshold pace / CSS",
            "BASE", "Build an aerobic base",
            "COMEBACK", "Come back after a break or an injury",
            "GENERAL", "Stay fit, general training");

    private static final Map<String, String> LANGUAGES = Map.of("en", "English", "fr", "French");

    private PlanGenerationPrompts() {
    }

    static String system() {
        return load("koval-plan-prompt") + "\n\n" + load("plan-generation");
    }

    static String user(PlanGenerationRequest r, RaceGoalResponse goal, LocalDate start, NotationThresholds thresholds,
                       LocalDate today) {
        StringBuilder sb = new StringBuilder("Write my training plan. My answers:\n\n");
        line(sb, "Today", today.toString());
        line(sb, "Language of the plan texts", LANGUAGES.getOrDefault(r.language(), "English"));
        line(sb, "Sport", SPORTS.get(r.sport()));
        line(sb, "Goal", GOALS.get(r.goalType()));
        line(sb, "Goal in my words", r.goal());
        if ("RACE".equals(r.goalType())) {
            line(sb, "Race", r.raceName());
            if (r.raceDate() != null) {
                long week = ChronoUnit.DAYS.between(start, r.raceDate()) / 7 + 1;
                line(sb, "Race date", r.raceDate() + " (" + r.raceDate().getDayOfWeek() + ", week " + week + " of the plan)");
            }
            line(sb, "Race distance / format", r.raceDistance());
            line(sb, "Target", r.targetTime());
        }
        if (goal != null) {
            line(sb, "Goal this plan prepares", goal.title());
            line(sb, "Goal priority", goal.priority() == null ? null : goal.priority()
                    + " (A = main goal of the season, B = important, C = training race)");
            line(sb, "Goal date", goal.date());
            line(sb, "Goal location", goal.location());
            line(sb, "Goal distance", goal.distance());
            line(sb, "Goal target", goal.targetTime());
            line(sb, "Goal notes", goal.notes());
        }
        line(sb, "Plan start (Monday)", start.toString());
        line(sb, "Number of weeks", String.valueOf(r.durationWeeks()));
        line(sb, "Level", r.level());
        line(sb, "Years of structured training", r.yearsTraining() == null ? null : String.valueOf(r.yearsTraining()));
        line(sb, "Current weekly training", hours(r.currentWeeklyHours()));
        line(sb, "Weekly hours available during the plan", hours(r.availableWeeklyHours()));
        line(sb, "Training days", String.join(", ", r.trainingDays()));
        line(sb, "Sessions per week (maximum)", String.valueOf(r.sessionsPerWeek()));
        line(sb, "Long session day", r.longSessionDay());
        line(sb, "Longest weekday session", r.maxWeekdayMinutes() == null ? null : r.maxWeekdayMinutes() + " min");
        if (r.indoorTrainer() != null) {
            line(sb, "Indoor trainer / treadmill", r.indoorTrainer() ? "yes" : "no");
        }
        line(sb, "Focus areas", join(r.focusAreas()));
        line(sb, "Constraints (injuries, travel, equipment)", r.constraints());
        line(sb, "Preferences", r.preferences());

        sb.append("\nMy reference values in Koval:\n\n");
        line(sb, "FTP", thresholds.ftp() == null ? "not set (use % and zones)" : thresholds.ftp() + " W");
        line(sb, "Run threshold pace", thresholds.thresholdPaceSecPerKm() == null
                ? "not set (use % and zones)" : pace(thresholds.thresholdPaceSecPerKm()) + "/km");
        line(sb, "Swim CSS", thresholds.cssSecPer100m() == null
                ? "not set (use % and zones)" : pace(thresholds.cssSecPer100m()) + "/100m");
        return sb.toString();
    }

    private static void line(StringBuilder sb, String label, String value) {
        if (value != null && !value.isBlank()) {
            sb.append("- ").append(label).append(": ").append(value.strip()).append('\n');
        }
    }

    private static String hours(Double h) {
        return h == null ? null : (h % 1 == 0 ? String.valueOf(h.intValue()) : String.valueOf(h)) + " h/week";
    }

    private static String join(List<String> values) {
        return values == null || values.isEmpty() ? null : String.join(", ", values);
    }

    private static String pace(int seconds) {
        return "%d:%02d".formatted(seconds / 60, seconds % 60);
    }

    private static String load(String name) {
        try {
            return new ClassPathResource("prompts/" + name + ".md").getContentAsString(StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException("Missing prompt " + name, e);
        }
    }
}
