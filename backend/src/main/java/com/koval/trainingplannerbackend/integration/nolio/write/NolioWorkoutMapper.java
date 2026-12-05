package com.koval.trainingplannerbackend.integration.nolio.write;

import com.koval.trainingplannerbackend.training.model.BlockType;
import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.model.WorkoutElement;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.StringJoiner;

/**
 * Maps a Training + its WorkoutElement tree to a Nolio API v2 planned-training body
 * (migration guide section 8: nodes {@code kind: step|repeat}, quantities as
 * {@code {value, unit}}, 1 or 2 {@code targets} per step, a target being required).
 *
 * Intensities are stored as % of FTP / threshold pace / CSS. They become absolute targets
 * when the athlete's reference is known (watts, {@code m:ss /km}, {@code m:ss /100m});
 * cycling without FTP uses Nolio's {@code metric} target (percent of the athlete's FTP).
 * Running/swimming without a reference pace keep the percent in the step comment.
 */
@Component
public class NolioWorkoutMapper {

    /** v2 accepts up to 3 levels of nested repeats. */
    private static final int MAX_REPEAT_DEPTH = 3;

    /** The athlete references used to turn percentages into absolute targets. */
    public record Athlete(Integer ftp, Integer thresholdPaceSecPerKm, Integer cssSecPer100m) {}

    /** Body for {@code POST planned/trainings/} and {@code PATCH planned/trainings/{id}/}. */
    public Map<String, Object> toPayload(Training training, String nolioSportId, Athlete athlete) {
        return toPayload(training, nolioSportId, athlete, plannedDate(training), null, null);
    }

    /**
     * Body for a workout placed on the athlete's calendar: {@code date} is the scheduled day,
     * {@code title} (when set) replaces the training's title, {@code notes} (coach / session notes)
     * are appended to the description.
     */
    public Map<String, Object> toPayload(Training training, String nolioSportId, Athlete athlete,
                                         LocalDate date, String title, String notes) {
        Map<String, Object> payload = new LinkedHashMap<>();
        String name = title != null && !title.isBlank() ? title : training.getTitle();
        payload.put("name", name == null || name.isBlank() ? "Koval workout" : name);
        payload.put("sport", nolioSportId);
        payload.put("date_start", date.toString());
        payload.put("description", description(training.getDescription(), notes));
        if (training.getEstimatedDurationSeconds() != null && training.getEstimatedDurationSeconds() > 0) {
            payload.put("duration", quantity(training.getEstimatedDurationSeconds(), "s"));
        }
        if (training.getEstimatedDistance() != null && training.getEstimatedDistance() > 0) {
            payload.put("distance", quantity(training.getEstimatedDistance(), "m"));
        }
        TargetContext ctx = new TargetContext(training.getSportType(), athlete);
        List<WorkoutElement> blocks = training.getBlocks();
        // null clears a workout that was removed in Koval; an empty array would be rejected.
        payload.put("workout", blocks == null || blocks.isEmpty() ? null : mapElements(blocks, ctx, 1));
        return payload;
    }

    /**
     * Nolio requires a calendar date for planned trainings. Library trainings have
     * no scheduled date, so the creation date is used: identical to "today" for
     * auto-synced new trainings, and stable across later update pushes.
     */
    private static String description(String trainingDescription, String notes) {
        String base = trainingDescription == null ? "" : trainingDescription.strip();
        if (notes == null || notes.isBlank()) return base;
        return base.isEmpty() ? notes.strip() : base + "\n\n" + notes.strip();
    }

    private LocalDate plannedDate(Training training) {
        return training.getCreatedAt() != null
                ? training.getCreatedAt().toLocalDate()
                : LocalDate.now();
    }

    private List<Map<String, Object>> mapElements(List<WorkoutElement> elements, TargetContext ctx, int depth) {
        List<Map<String, Object>> out = new ArrayList<>(elements.size());
        for (WorkoutElement element : elements) {
            if (element.isSet() && depth <= MAX_REPEAT_DEPTH) {
                out.add(mapRepeat(element, ctx, depth));
            } else if (element.isSet()) {
                // Deeper than Nolio supports: unroll the set inline.
                int times = element.repetitions() != null ? Math.max(1, element.repetitions()) : 1;
                for (int i = 0; i < times; i++) {
                    out.addAll(mapElements(element.elements(), ctx, depth));
                    addRest(out, element, ctx);
                }
            } else {
                out.add(mapStep(element, ctx));
            }
        }
        return out;
    }

    private Map<String, Object> mapRepeat(WorkoutElement set, TargetContext ctx, int depth) {
        Map<String, Object> repeat = new LinkedHashMap<>();
        repeat.put("kind", "repeat");
        repeat.put("times", set.repetitions() != null ? Math.max(1, set.repetitions()) : 1);
        List<Map<String, Object>> steps = mapElements(set.elements() == null ? List.of() : set.elements(), ctx, depth + 1);
        addRest(steps, set, ctx);
        repeat.put("steps", steps);
        return repeat;
    }

    private void addRest(List<Map<String, Object>> steps, WorkoutElement set, TargetContext ctx) {
        if (set.restDurationSeconds() == null || set.restDurationSeconds() <= 0) return;
        Map<String, Object> step = new LinkedHashMap<>();
        step.put("kind", "step");
        step.put("intensity", "rest");
        step.put("duration", quantity(set.restDurationSeconds(), "s"));
        Integer restIntensity = set.restIntensity();
        Target target = restIntensity != null && restIntensity > 0
                ? ctx.target(restIntensity, restIntensity)
                : Target.NONE;
        step.put("targets", List.of(target.json()));
        if (target.note() != null) step.put("comment", target.note());
        steps.add(step);
    }

    private Map<String, Object> mapStep(WorkoutElement element, TargetContext ctx) {
        Map<String, Object> step = new LinkedHashMap<>();
        step.put("kind", "step");
        step.put("intensity", mapIntensity(element));

        if (element.distanceMeters() != null && element.distanceMeters() > 0) {
            step.put("distance", quantity(element.distanceMeters(), "m"));
        } else if (element.durationSeconds() != null && element.durationSeconds() > 0) {
            step.put("duration", quantity(element.durationSeconds(), "s"));
        }
        if (element.type() == BlockType.FREE) {
            step.put("lap_advance", true);
        }

        Target target;
        if (element.type() == BlockType.RAMP && element.intensityStart() != null && element.intensityEnd() != null) {
            target = ctx.target(element.intensityStart(), element.intensityEnd());
        } else if (element.intensityTarget() != null && element.intensityTarget() > 0) {
            target = ctx.target(element.intensityTarget(), element.intensityTarget());
        } else {
            target = Target.NONE;
        }
        List<Map<String, Object>> targets = new ArrayList<>(2);
        boolean hasCadence = element.cadenceTarget() != null && element.cadenceTarget() > 0;
        if (target == Target.NONE && hasCadence) {
            targets.add(ctx.cadenceTarget(element.cadenceTarget()));
        } else {
            targets.add(target.json());
            if (hasCadence) targets.add(ctx.cadenceTarget(element.cadenceTarget()));
        }
        step.put("targets", targets);

        String comment = buildComment(element, target.note());
        if (comment != null) {
            step.put("comment", comment);
        }
        return step;
    }

    private String mapIntensity(WorkoutElement element) {
        BlockType type = element.type();
        if (type == null) return "work";
        return switch (type) {
            case WARMUP -> "warmup";
            case COOLDOWN -> "cooldown";
            case PAUSE, TRANSITION -> "rest";
            case RAMP -> isRampDown(element) ? "ramp_down" : "ramp_up";
            case FREE -> "freeride";
            case INTERVAL, STEADY -> "work";
        };
    }

    private boolean isRampDown(WorkoutElement element) {
        return element.intensityStart() != null
                && element.intensityEnd() != null
                && element.intensityEnd() < element.intensityStart();
    }

    /** Carries everything Nolio's format has no field for: label, notes, zone, stroke, unresolved %. */
    private String buildComment(WorkoutElement element, String targetNote) {
        StringJoiner joiner = new StringJoiner("\n");
        if (element.label() != null && !element.label().isBlank()) {
            joiner.add(element.label());
        }
        if (element.description() != null && !element.description().isBlank()) {
            joiner.add(element.description());
        }
        if (targetNote != null) {
            joiner.add(targetNote);
        }
        String zone = element.zoneLabel() != null ? element.zoneLabel() : element.zoneTarget();
        if (zone != null && !zone.isBlank()) {
            joiner.add("Zone: " + zone);
        }
        if (element.strokeType() != null) {
            joiner.add("Stroke: " + element.strokeType().name());
        }
        if (element.equipment() != null && !element.equipment().isEmpty()) {
            joiner.add("Equipment: " + String.join(", ",
                    element.equipment().stream().map(Enum::name).toList()));
        }
        return joiner.length() > 0 ? joiner.toString() : null;
    }

    private static Map<String, Object> quantity(Number value, String unit) {
        Map<String, Object> quantity = new LinkedHashMap<>();
        quantity.put("value", value);
        quantity.put("unit", unit);
        return quantity;
    }

    /** A v2 target object, plus a note for the step comment when the target could not be absolute. */
    private record Target(Map<String, Object> json, String note) {
        static final Target NONE = new Target(Map.of("type", "no_target"), null);
    }

    /** Sport-dependent target emission. */
    private record TargetContext(SportType sport, Athlete athlete) {

        Target target(int startPercent, int endPercent) {
            int low = Math.min(startPercent, endPercent);
            int high = Math.max(startPercent, endPercent);
            if (sport == SportType.RUNNING) {
                return paceTarget(low, high, athlete == null ? null : athlete.thresholdPaceSecPerKm(), "/km");
            }
            if (sport == SportType.SWIMMING) {
                return paceTarget(low, high, athlete == null ? null : athlete.cssSecPer100m(), "/100m");
            }
            if (low <= 0) low = high;
            Integer ftp = athlete == null ? null : athlete.ftp();
            if (ftp != null && ftp > 0) {
                Map<String, Object> raw = new LinkedHashMap<>();
                raw.put("type", "raw");
                raw.put("value", Math.round(low * ftp / 100f));
                if (high != low) raw.put("value_max", Math.round(high * ftp / 100f));
                raw.put("unit", "W");
                return new Target(raw, null);
            }
            Map<String, Object> metric = new LinkedHashMap<>();
            metric.put("type", "metric");
            metric.put("metric", "FTP");
            metric.put("percent", low);
            if (high != low) metric.put("percent_max", high);
            return new Target(metric, null);
        }

        /**
         * A higher % is faster: pace = reference / (percent / 100). The slower pace goes in
         * {@code value} and the faster in {@code value_max} (order does not matter on write).
         */
        private static Target paceTarget(int low, int high, Integer referenceSeconds, String unit) {
            if (low <= 0) low = high;
            if (referenceSeconds == null || referenceSeconds <= 0 || low <= 0) {
                String range = low == high ? low + "%" : low + "–" + high + "%";
                return new Target(Map.of("type", "no_target"), "Target: " + range + " of threshold");
            }
            Map<String, Object> raw = new LinkedHashMap<>();
            raw.put("type", "raw");
            raw.put("value", formatPace(referenceSeconds / (low / 100.0)));
            if (high != low) raw.put("value_max", formatPace(referenceSeconds / (high / 100.0)));
            raw.put("unit", unit);
            return new Target(raw, null);
        }

        Map<String, Object> cadenceTarget(int cadence) {
            Map<String, Object> raw = new LinkedHashMap<>();
            raw.put("type", "raw");
            raw.put("value", cadence);
            raw.put("unit", sport == SportType.RUNNING ? "ppm" : "rpm");
            return raw;
        }

        private static String formatPace(double seconds) {
            long rounded = Math.round(seconds);
            return "%d:%02d".formatted(rounded / 60, rounded % 60);
        }
    }
}
