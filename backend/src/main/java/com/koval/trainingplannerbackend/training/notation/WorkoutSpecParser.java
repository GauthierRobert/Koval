package com.koval.trainingplannerbackend.training.notation;

import com.koval.trainingplannerbackend.training.model.BlockType;
import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.model.TrainingType;
import com.koval.trainingplannerbackend.training.model.WorkoutElement;
import com.koval.trainingplannerbackend.training.model.WorkoutElementFlattener;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

/**
 * Reads one workout written as pipe-separated fields:
 * {@code [SPORT |] [Title |] [TYPE |] notation [| desc: text]}. The notation is always the last field
 * (before an optional {@code desc:} field); sport and type are recognised by their names.
 */
public final class WorkoutSpecParser {

    private static final Map<String, SportType> SPORTS = Map.ofEntries(
            Map.entry("CYCLING", SportType.CYCLING), Map.entry("BIKE", SportType.CYCLING),
            Map.entry("VELO", SportType.CYCLING), Map.entry("VÉLO", SportType.CYCLING),
            Map.entry("RIDE", SportType.CYCLING), Map.entry("CYCLE", SportType.CYCLING),
            Map.entry("RUNNING", SportType.RUNNING), Map.entry("RUN", SportType.RUNNING),
            Map.entry("CAP", SportType.RUNNING), Map.entry("COURSE", SportType.RUNNING),
            Map.entry("SWIMMING", SportType.SWIMMING), Map.entry("SWIM", SportType.SWIMMING),
            Map.entry("NATATION", SportType.SWIMMING), Map.entry("NAT", SportType.SWIMMING),
            Map.entry("BRICK", SportType.BRICK), Map.entry("TRI", SportType.BRICK),
            Map.entry("TRIATHLON", SportType.BRICK), Map.entry("MULTI", SportType.BRICK));

    private static final Map<String, TrainingType> TYPE_ALIASES = Map.of(
            "SS", TrainingType.SWEET_SPOT, "SWEETSPOT", TrainingType.SWEET_SPOT,
            "VO2", TrainingType.VO2MAX, "ENDURANCE", TrainingType.ENDURANCE,
            "SEUIL", TrainingType.THRESHOLD, "RECUP", TrainingType.RECOVERY);

    private WorkoutSpecParser() {
    }

    /** The sport for a name or alias (BIKE, RUN, SWIM, BRICK…), or null when unknown. */
    public static SportType sport(String word) {
        return word == null ? null : SPORTS.get(word.trim().toUpperCase(Locale.ROOT));
    }

    /**
     * Parses {@code spec}. When the line names no sport, {@code defaultSport} is used; when that is
     * null too the line is rejected. Throws {@link WorkoutNotationException} on invalid input.
     */
    public static WorkoutDraft parse(String spec, int line, SportType defaultSport, NotationThresholds thresholds) {
        List<String> fields = new ArrayList<>();
        String description = null;
        for (String raw : spec.split("\\|", -1)) {
            String f = raw.trim();
            String lower = f.toLowerCase(Locale.ROOT);
            if (lower.startsWith("desc:") || lower.startsWith("description:")) {
                description = f.substring(f.indexOf(':') + 1).trim();
            } else if (!f.isEmpty()) {
                fields.add(f);
            }
        }
        if (fields.isEmpty()) throw new WorkoutNotationException("The line has no workout", -1);

        SportType sport = sport(fields.getFirst());
        if (sport != null) fields.removeFirst();
        else sport = defaultSport;
        if (sport == null) {
            throw new WorkoutNotationException("Start the line with the sport: BIKE, RUN, SWIM or BRICK", -1);
        }
        if (fields.isEmpty()) throw new WorkoutNotationException("The line has no workout notation", -1);

        String notation = fields.removeLast();
        TrainingType type = null;
        String title = null;
        for (String f : fields) {
            TrainingType t = trainingType(f);
            if (t != null && type == null) {
                type = t;
            } else if (title == null) {
                title = f;
            } else {
                throw new WorkoutNotationException("Unexpected field '" + f
                        + "': write [SPORT |] [Title |] [TYPE |] notation", -1);
            }
        }

        List<WorkoutElement> blocks = WorkoutNotationParser.parse(notation, thresholds, sport);
        String finalTitle = title != null ? title : autoTitle(sport, blocks);
        return new WorkoutDraft(line, sport, finalTitle, Objects.requireNonNullElse(type, TrainingType.MIXED),
                description, notation, blocks);
    }

    /** A type written in capitals (THRESHOLD, SWEET_SPOT, SS…), so a title like "Sweet spot" stays a title. */
    private static TrainingType trainingType(String word) {
        if (!word.equals(word.toUpperCase(Locale.ROOT))) return null;
        String key = word.trim().toUpperCase(Locale.ROOT).replace(' ', '_').replace('-', '_');
        if (TYPE_ALIASES.containsKey(key)) return TYPE_ALIASES.get(key);
        for (TrainingType t : TrainingType.values()) {
            if (t.name().equals(key)) return t;
        }
        return null;
    }

    /** "Run 45min", "Bike 1h30", "Swim 2.4km" — used when a line has no title. */
    static String autoTitle(SportType sport, List<WorkoutElement> blocks) {
        List<WorkoutElement> flat = WorkoutElementFlattener.flatten(blocks);
        // Rests don't make a workout time-based: a swim set with 15 s rests is still "Swim 1km".
        int seconds = flat.stream().filter(b -> b.type() != BlockType.PAUSE)
                .mapToInt(b -> b.durationSeconds() != null ? b.durationSeconds() : 0).sum();
        int meters = flat.stream().mapToInt(b -> b.distanceMeters() != null ? b.distanceMeters() : 0).sum();
        String name = switch (sport) {
            case CYCLING -> "Bike";
            case RUNNING -> "Run";
            case SWIMMING -> "Swim";
            case BRICK -> "Brick";
        };
        int totalSeconds = flat.stream().mapToInt(b -> b.durationSeconds() != null ? b.durationSeconds() : 0).sum();
        String amount;
        if (meters == 0 || seconds >= 60) {
            int minutes = Math.round(totalSeconds / 60f);
            amount = minutes >= 60 ? (minutes / 60) + "h" + (minutes % 60 == 0 ? "" : String.format("%02d", minutes % 60))
                    : minutes + "min";
        } else {
            amount = meters >= 1000 ? (meters % 1000 == 0 ? meters / 1000 + "km"
                    : String.format(Locale.ROOT, "%.1fkm", meters / 1000.0)) : meters + "m";
        }
        return name + " " + amount;
    }
}
