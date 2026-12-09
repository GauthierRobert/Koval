package com.koval.trainingplannerbackend.integration.garmin;

import com.koval.trainingplannerbackend.training.model.BlockType;
import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.model.SwimmingTraining;
import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.model.WorkoutElement;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Builds a Garmin Training API workout payload from a {@link Training}.
 *
 * <p>Garmin's {@code steps} are polymorphic on {@code type}: a {@code WorkoutStep} (one segment,
 * with an {@code intensity} such as {@code WARMUP}/{@code INTERVAL}/{@code REST}, a
 * {@code durationType}/{@code durationValue} and an optional target) or a
 * {@code WorkoutRepeatStep} (a {@code repeatValue} and nested {@code steps}). {@code stepOrder}
 * numbers every step, repeat steps and their children included, in document order.
 *
 * <p>Cycling intensities become power targets in % of FTP (Garmin resolves them with the FTP
 * stored on the athlete's Garmin account); other sports keep the intensity in the step
 * description, because Garmin pace targets are absolute speeds. The rest between the reps of a
 * set is placed inside the repeat, so Garmin also plays it after the last rep.
 */
public class GarminWorkoutMapper {

    static final String STEP = "WorkoutStep";
    static final String REPEAT_STEP = "WorkoutRepeatStep";
    /** Half-width of the power band around a steady target, in % of FTP. */
    private static final int POWER_BAND = 3;

    public Map<String, Object> map(Training training) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("workoutName", training.getTitle() != null ? training.getTitle() : "Koval Workout");
        String sport = toGarminSport(training.getSportType());
        payload.put("sport", sport);
        if (training.getDescription() != null && !training.getDescription().isBlank()) {
            payload.put("description", training.getDescription());
        }
        if (training.getEstimatedDurationSeconds() != null) {
            payload.put("estimatedDurationInSecs", training.getEstimatedDurationSeconds());
        }
        if (training.getEstimatedDistance() != null) {
            payload.put("estimatedDistanceInMeters", training.getEstimatedDistance());
        }
        if (training instanceof SwimmingTraining swim && swim.getPoolLengthMeters() != null) {
            payload.put("poolLength", swim.getPoolLengthMeters());
            payload.put("poolLengthUnit", "METER");
        }
        payload.put("workoutProvider", "Koval");
        payload.put("workoutSourceId", "Koval");

        boolean powerTargets = training.getSportType() == SportType.CYCLING;
        payload.put("steps", steps(training.getBlocks(), new int[]{1}, powerTargets));
        return payload;
    }

    private List<Map<String, Object>> steps(List<WorkoutElement> elements, int[] order, boolean powerTargets) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (elements == null) return out;
        for (WorkoutElement el : elements) {
            Map<String, Object> step = element(el, order, powerTargets);
            if (step != null) out.add(step);
        }
        return out;
    }

    private Map<String, Object> element(WorkoutElement el, int[] order, boolean powerTargets) {
        if (el == null) return null;
        if (el.isSet()) return repeat(el, order, powerTargets);
        if (el.durationSeconds() == null && el.distanceMeters() == null) return null;
        Integer low = null;
        Integer high = null;
        if (powerTargets && el.intensityTarget() != null) {
            low = el.intensityTarget() - POWER_BAND;
            high = el.intensityTarget() + POWER_BAND;
        } else if (powerTargets && el.intensityStart() != null && el.intensityEnd() != null) {
            low = Math.min(el.intensityStart(), el.intensityEnd());
            high = Math.max(el.intensityStart(), el.intensityEnd());
        }
        return step(order, intensity(el.type()), el.durationSeconds(), el.distanceMeters(), leafLabel(el),
                low, high);
    }

    private Map<String, Object> repeat(WorkoutElement set, int[] order, boolean powerTargets) {
        Map<String, Object> repeat = new LinkedHashMap<>();
        repeat.put("type", REPEAT_STEP);
        repeat.put("stepOrder", order[0]++);
        repeat.put("repeatType", "REPEAT_UNTIL_STEPS_CMPLT");
        repeat.put("repeatValue", set.repetitions() != null ? set.repetitions() : 1);

        List<Map<String, Object>> children = steps(set.elements(), order, powerTargets);
        if (set.restDurationSeconds() != null && set.restDurationSeconds() > 0) {
            boolean active = set.restIntensity() != null && set.restIntensity() > 0;
            boolean target = active && powerTargets;
            children.add(step(order, active ? "RECOVERY" : "REST", set.restDurationSeconds(), null,
                    active ? "Recovery " + set.restIntensity() + "%" : "Rest",
                    target ? Integer.valueOf(set.restIntensity() - POWER_BAND) : null,
                    target ? Integer.valueOf(set.restIntensity() + POWER_BAND) : null));
        }
        repeat.put("steps", children);
        return repeat;
    }

    private static Map<String, Object> step(int[] order, String intensity, Integer durationSec,
                                            Integer distanceMeters, String description,
                                            Integer powerLow, Integer powerHigh) {
        Map<String, Object> step = new LinkedHashMap<>();
        step.put("type", STEP);
        step.put("stepOrder", order[0]++);
        step.put("intensity", intensity);
        step.put("description", description);
        if (durationSec != null) {
            step.put("durationType", "TIME");
            step.put("durationValue", durationSec);
        } else if (distanceMeters != null) {
            step.put("durationType", "DISTANCE");
            step.put("durationValue", distanceMeters);
            step.put("durationValueType", "METER");
        } else {
            step.put("durationType", "OPEN");
        }
        if (powerLow != null && powerHigh != null) {
            step.put("targetType", "POWER");
            step.put("targetValueLow", Math.max(0, powerLow));
            step.put("targetValueHigh", powerHigh);
            step.put("targetValueType", "PERCENT");
        } else {
            step.put("targetType", "OPEN");
        }
        return step;
    }

    private static String leafLabel(WorkoutElement el) {
        String base = el.label();
        if (base == null || base.isBlank()) {
            base = el.type() != null ? capital(el.type().name()) : "Step";
        }
        if (el.intensityTarget() != null) return base + " " + el.intensityTarget() + "%";
        if (el.intensityStart() != null && el.intensityEnd() != null) {
            return base + " " + el.intensityStart() + "-" + el.intensityEnd() + "%";
        }
        return base;
    }

    private static String intensity(BlockType type) {
        if (type == null) return "ACTIVE";
        return switch (type) {
            case WARMUP -> "WARMUP";
            case COOLDOWN -> "COOLDOWN";
            case PAUSE -> "REST";
            case INTERVAL -> "INTERVAL";
            default -> "ACTIVE";
        };
    }

    private static String toGarminSport(SportType sport) {
        if (sport == null) return "GENERIC";
        return switch (sport) {
            case CYCLING -> "CYCLING";
            case RUNNING -> "RUNNING";
            case SWIMMING -> "LAP_SWIMMING";
            default -> "GENERIC";
        };
    }

    private static String capital(String s) {
        return s.isEmpty() ? s : Character.toUpperCase(s.charAt(0)) + s.substring(1).toLowerCase();
    }
}
