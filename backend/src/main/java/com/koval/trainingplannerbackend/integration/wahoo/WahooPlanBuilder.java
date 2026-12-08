package com.koval.trainingplannerbackend.integration.wahoo;

import com.koval.trainingplannerbackend.training.model.BlockType;
import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.model.WorkoutElement;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Builds a Wahoo {@code plan.json} (public format 1.0.0) from a {@link Training}: a {@code header}
 * and a tree of {@code intervals}. Only biking ({@code workout_type_family} 0) and running (1)
 * exist, so swims and bricks are not sent.
 *
 * <p>Targets are relative, so the ELEMNT / KICKR follow the athlete's current thresholds:
 * cycling uses {@code ftp} (a fraction, 1.0 = 100% FTP, with the FTP in watts in the header),
 * running uses {@code threshold_speed} (Koval's pace % is already a % of threshold speed; the
 * header carries the speed in m/s). Without the threshold the interval keeps its duration but has
 * no target: the push never fails on a missing FTP or pace. Bike computers only use the first
 * target of an interval, so power comes before cadence.
 *
 * <p>Sets map to {@code repeat} intervals ({@code exit_trigger_value} counts the repeats AFTER
 * the first one) and can nest. The format has no ramps: a RAMP is split into equal steps.
 */
public class WahooPlanBuilder {

    static final String VERSION = "1.0.0";
    static final int FAMILY_BIKING = 0;
    static final int FAMILY_RUNNING = 1;
    static final int LOCATION_OUTDOOR = 1;
    /** Half-width of the target band around the planned %, as a fraction of the threshold. */
    static final double TARGET_BAND = 0.03;
    private static final int CADENCE_BAND = 5;
    private static final int MAX_NAME = 100;
    private static final int MAX_DESCRIPTION = 5000;
    private static final int RAMP_STEP_SECONDS = 60;
    private static final int MAX_RAMP_STEPS = 10;

    /** Whether Wahoo can play this sport (biking or running). */
    public static boolean supports(Training training) {
        return training != null
                && (training.getSportType() == SportType.CYCLING || training.getSportType() == SportType.RUNNING);
    }

    /**
     * @param ftp                 athlete FTP in watts (cycling targets), or null
     * @param thresholdPaceSecKm  athlete threshold pace in seconds per km (running targets), or null
     */
    public Map<String, Object> build(Training training, String title, Integer ftp, Integer thresholdPaceSecKm) {
        boolean cycling = training.getSportType() == SportType.CYCLING;
        Map<String, Object> header = new LinkedHashMap<>();
        header.put("name", truncate(title != null && !title.isBlank() ? title : training.getTitle(), MAX_NAME));
        header.put("version", VERSION);
        String description = training.getDescription();
        if (description != null && !description.isBlank()) {
            header.put("description", truncate(description, MAX_DESCRIPTION));
        }
        header.put("workout_type_family", cycling ? FAMILY_BIKING : FAMILY_RUNNING);
        header.put("workout_type_location", LOCATION_OUTDOOR);

        Target target = Target.NONE;
        if (cycling && ftp != null && ftp > 0) {
            header.put("ftp", ftp);
            target = Target.FTP;
        } else if (!cycling && thresholdPaceSecKm != null && thresholdPaceSecKm > 0) {
            header.put("threshold_speed", round(1000.0 / thresholdPaceSecKm, 3));
            target = Target.THRESHOLD_SPEED;
        }

        Map<String, Object> plan = new LinkedHashMap<>();
        plan.put("header", header);
        plan.put("intervals", intervals(training.getBlocks(), target, cycling));
        return plan;
    }

    private List<Map<String, Object>> intervals(List<WorkoutElement> elements, Target target, boolean cycling) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (elements == null) return out;
        for (WorkoutElement element : elements) {
            if (element == null) continue;
            if (element.isSet()) appendSet(element, target, cycling, out);
            else appendLeaf(element, target, cycling, out);
        }
        return out;
    }

    private void appendSet(WorkoutElement set, Target target, boolean cycling, List<Map<String, Object>> out) {
        List<Map<String, Object>> children = intervals(set.elements(), target, cycling);
        Integer rest = set.restDurationSeconds();
        if (rest != null && rest > 0) {
            boolean active = set.restIntensity() != null && set.restIntensity() > 0;
            children.add(interval("Rest", "time", rest, active ? "recover" : "rest",
                    active ? targets(set.restIntensity(), null, target, cycling) : List.of()));
        }
        if (children.isEmpty()) return;
        int reps = set.repetitions() != null && set.repetitions() > 0 ? set.repetitions() : 1;
        Map<String, Object> repeat = new LinkedHashMap<>();
        repeat.put("name", reps + "x");
        repeat.put("exit_trigger_type", "repeat");
        repeat.put("exit_trigger_value", reps - 1);
        repeat.put("intervals", children);
        out.add(repeat);
    }

    private void appendLeaf(WorkoutElement leaf, Target target, boolean cycling, List<Map<String, Object>> out) {
        boolean byTime = leaf.durationSeconds() != null && leaf.durationSeconds() > 0;
        boolean byDistance = !byTime && leaf.distanceMeters() != null && leaf.distanceMeters() > 0;
        if (!byTime && !byDistance) return;
        String trigger = byTime ? "time" : "distance";
        int length = byTime ? leaf.durationSeconds() : leaf.distanceMeters();
        String name = name(leaf);
        String intensity = intensityType(leaf.type());

        if (leaf.type() == BlockType.RAMP && leaf.intensityStart() != null && leaf.intensityEnd() != null) {
            appendRamp(leaf, name, trigger, length, byTime, target, cycling, out);
            return;
        }
        List<Map<String, Object>> targets = leaf.type() == BlockType.PAUSE || leaf.type() == BlockType.FREE
                ? List.of()
                : targets(leaf.intensityTarget(), leaf.cadenceTarget(), target, cycling);
        out.add(interval(name, trigger, length, intensity, targets));
    }

    /** A ramp becomes N equal steps whose target climbs (or falls) linearly from start to end. */
    private void appendRamp(WorkoutElement leaf, String name, String trigger, int length, boolean byTime,
                            Target target, boolean cycling, List<Map<String, Object>> out) {
        int steps = byTime ? Math.max(2, Math.min(MAX_RAMP_STEPS, length / RAMP_STEP_SECONDS)) : 4;
        int start = leaf.intensityStart();
        int end = leaf.intensityEnd();
        int done = 0;
        for (int i = 0; i < steps; i++) {
            int stepLength = i == steps - 1 ? length - done : length / steps;
            done += stepLength;
            // Each step targets the middle of its slice of the ramp.
            int percent = (int) Math.round(start + (end - start) * (i + 0.5) / steps);
            out.add(interval(name + " " + (i + 1) + "/" + steps, trigger, stepLength,
                    intensityType(leaf.type()), targets(percent, leaf.cadenceTarget(), target, cycling)));
        }
    }

    private List<Map<String, Object>> targets(Integer percent, Integer cadence, Target target, boolean cycling) {
        List<Map<String, Object>> targets = new ArrayList<>();
        if (percent != null && percent > 0 && target != Target.NONE) {
            double center = percent / 100.0;
            targets.add(range(target.type, Math.max(0, round(center - TARGET_BAND, 2)), round(center + TARGET_BAND, 2)));
        }
        if (cycling && cadence != null && cadence > 0) {
            targets.add(range("rpm", Math.max(0, cadence - CADENCE_BAND), cadence + CADENCE_BAND));
        }
        return targets;
    }

    private static Map<String, Object> interval(String name, String trigger, int value, String intensity,
                                                List<Map<String, Object>> targets) {
        Map<String, Object> interval = new LinkedHashMap<>();
        interval.put("name", name);
        interval.put("exit_trigger_type", trigger);
        interval.put("exit_trigger_value", value);
        interval.put("intensity_type", intensity);
        if (!targets.isEmpty()) interval.put("targets", targets);
        return interval;
    }

    private static Map<String, Object> range(String type, Number low, Number high) {
        Map<String, Object> range = new LinkedHashMap<>();
        range.put("type", type);
        range.put("low", low);
        range.put("high", high);
        return range;
    }

    static String intensityType(BlockType type) {
        if (type == null) return "active";
        return switch (type) {
            case WARMUP -> "wu";
            case COOLDOWN -> "cd";
            case PAUSE -> "rest";
            default -> "active";
        };
    }

    private static String name(WorkoutElement leaf) {
        if (leaf.label() != null && !leaf.label().isBlank()) return truncate(leaf.label(), MAX_NAME);
        if (leaf.type() == null) return "Interval";
        return switch (leaf.type()) {
            case WARMUP -> "Warm up";
            case COOLDOWN -> "Cool down";
            case PAUSE -> "Rest";
            case RAMP -> "Ramp";
            case STEADY -> "Steady";
            case FREE -> "Free";
            default -> "Interval";
        };
    }

    private static double round(double value, int decimals) {
        double factor = Math.pow(10, decimals);
        return Math.round(value * factor) / factor;
    }

    private static String truncate(String value, int max) {
        if (value == null || value.isBlank()) return "Koval workout";
        return value.length() <= max ? value : value.substring(0, max);
    }

    private enum Target {
        NONE(null), FTP("ftp"), THRESHOLD_SPEED("threshold_speed");

        final String type;

        Target(String type) {
            this.type = type;
        }
    }
}
