package com.koval.trainingplannerbackend.integration.nolio.webhook;

import com.fasterxml.jackson.databind.JsonNode;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.integration.nolio.NolioObjects;
import com.koval.trainingplannerbackend.integration.nolio.NolioSportCatalog;
import com.koval.trainingplannerbackend.training.model.BlockType;
import com.koval.trainingplannerbackend.training.model.CyclingTraining;
import com.koval.trainingplannerbackend.training.model.RunningTraining;
import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.model.SwimmingTraining;
import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.model.WorkoutElement;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.StringJoiner;

/**
 * Maps a Nolio API v2 planned training ({@code GET planned/trainings/{id}/}) to a
 * {@link Training}. The inverse of {@code NolioWorkoutMapper}: v2 workout nodes are
 * {@code kind: step|repeat} with quantity objects and 1-2 {@code targets}. Targets become
 * % intensities when convertible (watts with a known FTP, pace with a known threshold
 * pace / CSS, or a {@code metric} percent); other targets are kept as block notes.
 * Strength nodes (exercise, superset, EMOM...) have no Koval equivalent and are skipped.
 * Returns null for sports we have no Training subclass for.
 */
@Component
public class NolioPlannedTrainingImportMapper {

    private final NolioSportCatalog sportCatalog;

    public NolioPlannedTrainingImportMapper(NolioSportCatalog sportCatalog) {
        this.sportCatalog = sportCatalog;
    }

    public Training map(User user, JsonNode planned) {
        SportType sport = sportCatalog.toSportType(user, NolioObjects.sportId(planned));
        return map(planned, sport, new References(user.getFtp(), user.getFunctionalThresholdPace(), user.getCriticalSwimSpeed()));
    }

    /** The athlete references used to turn absolute targets into percentages. */
    record References(Integer ftp, Integer thresholdPaceSecPerKm, Integer cssSecPer100m) {}

    Training map(JsonNode planned, SportType sport, References refs) {
        Training training = newTrainingFor(sport);
        if (training == null) {
            return null;
        }
        String name = NolioObjects.text(planned, "name");
        training.setTitle(name != null ? name : "Nolio workout");
        String description = NolioObjects.text(planned, "description");
        if (description != null) {
            training.setDescription(description);
        }
        Double duration = NolioObjects.seconds(planned.path("duration"));
        if (duration != null && duration > 0) {
            training.setEstimatedDurationSeconds((int) Math.round(duration));
        }
        Double meters = NolioObjects.meters(planned.path("distance"));
        if (meters != null && meters > 0) {
            training.setEstimatedDistance((int) Math.round(meters));
        }
        Double load = NolioObjects.value(planned.path("load").path("coggan"));
        if (load != null && load > 0) {
            training.setEstimatedTss((int) Math.round(load));
        }

        JsonNode workout = planned.path("workout");
        if (workout.isArray() && !workout.isEmpty()) {
            training.setBlocks(mapNodes(workout, new Context(sport, refs)));
        }
        return training;
    }

    private Training newTrainingFor(SportType sport) {
        if (sport == null) return null;
        return switch (sport) {
            case CYCLING -> new CyclingTraining();
            case RUNNING -> new RunningTraining();
            case SWIMMING -> new SwimmingTraining();
            case BRICK -> null; // never produced by NolioSportCatalog.toSportType
        };
    }

    private List<WorkoutElement> mapNodes(JsonNode nodes, Context ctx) {
        List<WorkoutElement> out = new ArrayList<>(nodes.size());
        for (JsonNode node : nodes) {
            switch (node.path("kind").asText("step")) {
                case "repeat" -> out.add(mapRepeat(node, ctx));
                case "step" -> out.add(mapStep(node, ctx));
                default -> { } // exercise, superset, emom, for_time, amrap: no Koval equivalent
            }
        }
        return out;
    }

    private WorkoutElement mapRepeat(JsonNode repeat, Context ctx) {
        int times = Math.max(1, repeat.path("times").asInt(1));
        List<WorkoutElement> children = mapNodes(repeat.path("steps"), ctx);
        return new WorkoutElement(times, children, null, null,
                null, null, null, null, null, null, null, null, null, null, null,
                null, null, null, null);
    }

    private WorkoutElement mapStep(JsonNode step, Context ctx) {
        Target primary = Target.NONE;
        Integer cadence = null;
        StringJoiner notes = new StringJoiner("\n");
        JsonNode targets = step.path("targets");
        if (targets.isArray()) {
            for (JsonNode node : targets) {
                if (isCadence(node)) {
                    Double value = NolioObjects.value(node.path("value"));
                    if (value != null && value > 0) cadence = (int) Math.round(value);
                    continue;
                }
                Target target = ctx.resolve(node);
                if (primary == Target.NONE && target.hasAny()) {
                    primary = target;
                } else if (target.text() != null) {
                    notes.add(target.text());
                }
            }
        }
        if (primary.text() != null) notes.add(primary.text());
        String comment = NolioObjects.text(step, "comment");
        if (comment != null) notes.add(comment);

        String intensity = step.path("intensity").asText("");
        BlockType type = blockType(intensity, primary, step.path("lap_advance").asBoolean(false));

        Double seconds = NolioObjects.seconds(step.path("duration"));
        Double meters = step.path("distance").isObject() ? NolioObjects.meters(step.path("distance")) : null;
        Integer durationSeconds = meters == null && seconds != null && seconds > 0 ? (int) Math.round(seconds) : null;
        Integer distanceMeters = meters != null && meters > 0 ? (int) Math.round(meters) : null;

        Integer intensityTarget = null;
        Integer intensityStart = null;
        Integer intensityEnd = null;
        if (type == BlockType.RAMP && primary.low() != null && primary.high() != null) {
            boolean down = "ramp_down".equals(intensity);
            intensityStart = down ? primary.high() : primary.low();
            intensityEnd = down ? primary.low() : primary.high();
        } else if (primary.percent() != null) {
            intensityTarget = primary.percent();
        }

        return new WorkoutElement(null, null, null, null,
                type, durationSeconds, distanceMeters, label(type), notes.length() > 0 ? notes.toString() : null,
                intensityTarget, intensityStart, intensityEnd, cadence, null, null,
                null, null, null, null);
    }

    private static boolean isCadence(JsonNode target) {
        String unit = target.path("unit").asText("");
        return "raw".equals(target.path("type").asText()) && ("rpm".equals(unit) || "ppm".equals(unit) || "spm".equals(unit));
    }

    private BlockType blockType(String intensity, Target target, boolean lapAdvance) {
        return switch (intensity) {
            case "warmup" -> BlockType.WARMUP;
            case "cooldown" -> BlockType.COOLDOWN;
            case "ramp_up", "ramp_down" -> BlockType.RAMP;
            // Rest with a target = active recovery; without = full pause.
            case "rest" -> target.hasAny() ? BlockType.STEADY : BlockType.PAUSE;
            case "freeride" -> BlockType.FREE;
            default -> lapAdvance && !target.hasAny() ? BlockType.FREE : BlockType.STEADY;
        };
    }

    private static String label(BlockType type) {
        return switch (type) {
            case WARMUP -> "Warmup";
            case COOLDOWN -> "Cooldown";
            case RAMP -> "Ramp";
            case PAUSE -> "Rest";
            case FREE -> "Free";
            default -> "Steady";
        };
    }

    /** A resolved target: percent bounds when convertible, otherwise a display text for the notes. */
    record Target(Integer low, Integer high, String text, boolean hasAny) {
        static final Target NONE = new Target(null, null, null, false);

        Integer percent() {
            if (low == null && high == null) return null;
            if (low == null) return high;
            if (high == null) return low;
            return Math.round((low + high) / 2f);
        }
    }

    private record Context(SportType sport, References refs) {

        Target resolve(JsonNode target) {
            return switch (target.path("type").asText("no_target")) {
                case "raw" -> raw(target);
                case "metric" -> metric(target);
                case "zone" -> new Target(null, null, "Zone " + target.path("zone").asText("?"), true);
                case "rpe" -> new Target(null, null, "RPE " + target.path("rpe").asText("?"), true);
                case "rir" -> new Target(null, null, "RIR " + target.path("rir").asText("?"), true);
                default -> Target.NONE;
            };
        }

        private Target metric(JsonNode target) {
            Double percent = NolioObjects.value(target.path("percent"));
            Double percentMax = NolioObjects.value(target.path("percent_max"));
            String metric = target.path("metric").asText("");
            String text = "%s%s of %s".formatted(
                    percent == null ? "?" : Math.round(percent),
                    percentMax == null ? "%" : "–" + Math.round(percentMax) + "%", metric);
            // Percent of FTP (bike) or of threshold pace/speed: same meaning as Koval's intensity.
            boolean reference = metric.equalsIgnoreCase("FTP") || metric.toUpperCase().contains("THRESHOLD")
                    || metric.equalsIgnoreCase("CSS");
            if (!reference || percent == null) return new Target(null, null, text, true);
            Integer low = (int) Math.round(percent);
            Integer high = percentMax == null ? low : (int) Math.round(percentMax);
            return new Target(Math.min(low, high), Math.max(low, high), null, true);
        }

        private Target raw(JsonNode target) {
            String unit = target.path("unit").asText("");
            JsonNode value = target.path("value");
            JsonNode valueMax = target.path("value_max");
            String text = describe(value, valueMax, unit);
            Integer ftp = refs.ftp();
            if ("W".equals(unit) && ftp != null && ftp > 0) {
                return percents(toPercent(NolioObjects.value(value), ftp), toPercent(NolioObjects.value(valueMax), ftp), text);
            }
            if ("/km".equals(unit) && refs.thresholdPaceSecPerKm() != null && refs.thresholdPaceSecPerKm() > 0) {
                return percents(paceToPercent(value, refs.thresholdPaceSecPerKm()), paceToPercent(valueMax, refs.thresholdPaceSecPerKm()), text);
            }
            if ("/100m".equals(unit) && refs.cssSecPer100m() != null && refs.cssSecPer100m() > 0) {
                return percents(paceToPercent(value, refs.cssSecPer100m()), paceToPercent(valueMax, refs.cssSecPer100m()), text);
            }
            return new Target(null, null, text, true);
        }

        private static Target percents(Integer a, Integer b, String text) {
            if (a == null && b == null) return new Target(null, null, text, true);
            if (a == null) a = b;
            if (b == null) b = a;
            return new Target(Math.min(a, b), Math.max(a, b), null, true);
        }

        private static Integer toPercent(Double watts, int ftp) {
            return watts == null ? null : (int) Math.round(watts / ftp * 100);
        }

        /** Pace {@code "m:ss"}: a faster pace is a higher % (reference / pace). */
        private static Integer paceToPercent(JsonNode pace, int referenceSeconds) {
            Integer seconds = parsePace(pace);
            return seconds == null || seconds <= 0 ? null : (int) Math.round(referenceSeconds * 100.0 / seconds);
        }

        private static Integer parsePace(JsonNode pace) {
            if (!pace.isTextual()) return null;
            String[] parts = pace.asText().trim().split(":");
            try {
                int total = 0;
                for (String part : parts) total = total * 60 + Integer.parseInt(part);
                return total;
            } catch (NumberFormatException e) {
                return null;
            }
        }

        private static String describe(JsonNode value, JsonNode valueMax, String unit) {
            String low = value.isMissingNode() || value.isNull() ? null : value.asText();
            String high = valueMax.isMissingNode() || valueMax.isNull() ? null : valueMax.asText();
            String range = low == null ? high : high == null ? low : low + "–" + high;
            if (range == null) return null;
            return unit.isBlank() ? range : range + " " + unit;
        }
    }
}
