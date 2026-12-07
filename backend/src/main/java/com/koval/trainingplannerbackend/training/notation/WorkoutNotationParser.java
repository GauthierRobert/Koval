package com.koval.trainingplannerbackend.training.notation;

import com.koval.trainingplannerbackend.training.model.BlockType;
import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.model.StrokeType;
import com.koval.trainingplannerbackend.training.model.SwimEquipment;
import com.koval.trainingplannerbackend.training.model.TransitionType;
import com.koval.trainingplannerbackend.training.model.WorkoutElement;
import com.koval.trainingplannerbackend.training.zone.ZoneUtils;
import com.koval.trainingplannerbackend.training.notation.NotationToken.Type;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Parses compact workout notation into {@link WorkoutElement}s, keeping repeats as sets. The grammar
 * is documented for users and MCP clients in {@link NotationGrammar#WORKOUT}.
 *
 * <pre>
 * workout ::= segment ( [SEP] segment )*                 SEP = '-' ',' '+' newline
 * segment ::= INT ('x'|'*') ( '(' workout ')' | segment ) [rest]
 *           | amount [kind] [target] clause*
 *           | ['amount'] ('T1'|'T2') clause*
 * rest    ::= 'r' amount [ INT '%' | 'P' ]
 * amount  ::= NUMBER ('h'|'min'|'mn'|'s'|'sec'|'km'|'m')
 * kind    ::= 'W' | 'C' | 'P' | 'F' | 'Free'
 * target  ::= N '%' | N '>' N '%' | N 'W' | N '>' N 'W' | 'Z'N | M:SS ['>' M:SS] '/' ('km'|'100m')
 * clause  ::= '@' INT | stroke | '+' equipment | '/' (M:SS | INT ['s']) | '"label"' | '{description}'
 * </pre>
 */
public final class WorkoutNotationParser {

    private static final int DEFAULT_TRANSITION_SECONDS = 60;

    private static final Map<String, StrokeType> STROKES = Map.ofEntries(
            Map.entry("FR", StrokeType.FREESTYLE), Map.entry("FREESTYLE", StrokeType.FREESTYLE),
            Map.entry("CRAWL", StrokeType.FREESTYLE),
            Map.entry("BK", StrokeType.BACKSTROKE), Map.entry("BACK", StrokeType.BACKSTROKE),
            Map.entry("BACKSTROKE", StrokeType.BACKSTROKE), Map.entry("DOS", StrokeType.BACKSTROKE),
            Map.entry("BR", StrokeType.BREASTSTROKE), Map.entry("BREAST", StrokeType.BREASTSTROKE),
            Map.entry("BREASTSTROKE", StrokeType.BREASTSTROKE), Map.entry("BRASSE", StrokeType.BREASTSTROKE),
            Map.entry("FLY", StrokeType.BUTTERFLY), Map.entry("BUTTERFLY", StrokeType.BUTTERFLY),
            Map.entry("PAP", StrokeType.BUTTERFLY), Map.entry("PAPILLON", StrokeType.BUTTERFLY),
            Map.entry("IM", StrokeType.IM), Map.entry("NAGES", StrokeType.IM),
            Map.entry("KICK", StrokeType.KICK), Map.entry("JAMBES", StrokeType.KICK),
            Map.entry("PULL", StrokeType.PULL), Map.entry("BRAS", StrokeType.PULL),
            Map.entry("DRILL", StrokeType.DRILL), Map.entry("EDUC", StrokeType.DRILL),
            Map.entry("CHOICE", StrokeType.CHOICE), Map.entry("CH", StrokeType.CHOICE));

    private static final Map<String, SwimEquipment> EQUIPMENT = Map.ofEntries(
            Map.entry("PADDLES", SwimEquipment.PADDLES), Map.entry("PADDLE", SwimEquipment.PADDLES),
            Map.entry("PLAQUETTES", SwimEquipment.PADDLES),
            Map.entry("BUOY", SwimEquipment.PULL_BUOY), Map.entry("PULLBUOY", SwimEquipment.PULL_BUOY),
            Map.entry("PULL_BUOY", SwimEquipment.PULL_BUOY), Map.entry("PB", SwimEquipment.PULL_BUOY),
            Map.entry("FINS", SwimEquipment.FINS), Map.entry("PALMES", SwimEquipment.FINS),
            Map.entry("SNORKEL", SwimEquipment.SNORKEL), Map.entry("TUBA", SwimEquipment.SNORKEL),
            Map.entry("BAND", SwimEquipment.BAND), Map.entry("ELASTIQUE", SwimEquipment.BAND),
            Map.entry("KICKBOARD", SwimEquipment.KICKBOARD), Map.entry("BOARD", SwimEquipment.KICKBOARD),
            Map.entry("PLANCHE", SwimEquipment.KICKBOARD));

    private final List<NotationToken> tokens;
    private final NotationThresholds thresholds;
    /** Sets the default % of a 'W'/'C' block with no target ({@link ZoneUtils#warmupPercent}). */
    private final SportType sport;
    private int index;

    private WorkoutNotationParser(List<NotationToken> tokens, NotationThresholds thresholds, SportType sport) {
        this.tokens = tokens;
        this.thresholds = thresholds;
        this.sport = sport;
    }

    /**
     * Parses {@code notation}. Absolute targets (watts, paces) are converted to % of threshold with
     * {@code thresholds}. Throws {@link WorkoutNotationException} on invalid input.
     */
    public static List<WorkoutElement> parse(String notation, NotationThresholds thresholds) {
        return parse(notation, thresholds, SportType.CYCLING);
    }

    /**
     * Parses {@code notation} for a workout of {@code sport}, which sets the default intensity of a
     * warm-up or cool-down written without a target (cycling 55/50 %, running 70/68 %, swimming
     * 84/82 % of threshold; brick as cycling).
     */
    public static List<WorkoutElement> parse(String notation, NotationThresholds thresholds, SportType sport) {
        if (notation == null || notation.isBlank()) {
            throw new WorkoutNotationException("The workout is empty", 0);
        }
        WorkoutNotationParser parser = new WorkoutNotationParser(NotationLexer.tokenize(notation.trim()),
                thresholds != null ? thresholds : NotationThresholds.NONE,
                sport != null ? sport : SportType.CYCLING);
        List<WorkoutElement> blocks = parser.sequence(false);
        if (!parser.peek().is(Type.EOF)) {
            throw parser.error("Unexpected '" + parser.peek().value() + "'");
        }
        if (blocks.isEmpty()) throw new WorkoutNotationException("The workout is empty", 0);
        return blocks;
    }

    // ── Structure ──────────────────────────────────────────────────────────────

    private List<WorkoutElement> sequence(boolean inSet) {
        List<WorkoutElement> blocks = new ArrayList<>();
        skipSeparators();
        while (!peek().is(Type.EOF) && !peek().is(Type.RPAREN)) {
            blocks.add(segment(inSet));
            skipSeparators();
        }
        return blocks;
    }

    private void skipSeparators() {
        while (peek().is(Type.SEP) || peek().is(Type.PLUS)) index++;
    }

    private WorkoutElement segment(boolean inSet) {
        if (peek().is(Type.TRANSITION)) {
            return transition(null);
        }
        NotationToken number = expect(Type.NUMBER, "Expected a duration, a distance or a repeat (e.g. 10min, 400m, 5x)");
        if (isRepeatToken(peek())) return repeat(number);
        return leaf(number, inSet);
    }

    private WorkoutElement repeat(NotationToken countToken) {
        int count = integer(countToken, "Repeat count");
        if (count < 1) throw errorAt(countToken, "Repeat count must be at least 1");
        index++; // x / *
        List<WorkoutElement> children;
        if (peek().is(Type.LPAREN)) {
            index++;
            children = sequence(true);
            expect(Type.RPAREN, "Expected ')' to close the repeat");
            if (children.isEmpty()) throw errorAt(countToken, "A repeat needs at least one block");
        } else {
            children = List.of(segment(true));
        }
        Integer restSeconds = null;
        Integer restIntensity = null;
        if (peek().isWord("r") && peek(1).is(Type.NUMBER)) {
            index++;
            restSeconds = amount(next());
            if (restSeconds == null) throw error("Rest between repeats must be a duration (e.g. r2min)");
            if (peek().is(Type.NUMBER) && peek(1).is(Type.PCT)) {
                restIntensity = integer(next(), "Rest intensity");
                index++;
            } else if (peek().isWord("P")) {
                index++;
            }
        }
        return new WorkoutElement(count, children, restSeconds, restIntensity,
                null, null, null, null, null, null, null, null, null, null, null, null, null, null, null);
    }

    private WorkoutElement leaf(NotationToken number, boolean inSet) {
        LeafDraft d = new LeafDraft();
        NotationToken unit = expect(Type.IDENT, "Expected a unit after " + number.value() + " (min, s, h, km, m)");
        double value = Double.parseDouble(number.value());
        switch (unit.value().toLowerCase(Locale.ROOT)) {
            case "h" -> d.durationSeconds = (int) Math.round(value * 3600);
            case "min", "mn" -> d.durationSeconds = (int) Math.round(value * 60);
            case "s", "sec" -> d.durationSeconds = (int) Math.round(value);
            case "km" -> d.distanceMeters = (int) Math.round(value * 1000);
            case "m" -> d.distanceMeters = (int) Math.round(value);
            default -> throw errorAt(unit, "Unknown unit '" + unit.value() + "' (use h, min, s, km or m)");
        }
        if ((d.durationSeconds != null && d.durationSeconds <= 0) || (d.distanceMeters != null && d.distanceMeters <= 0)) {
            throw errorAt(number, "Duration and distance must be positive");
        }
        if (peek().is(Type.TRANSITION)) return transition(d);
        clauses(d, false); // stroke/equipment may come before the target: 100m FR 1:40/100m
        kindAndTarget(d, inSet);
        clauses(d, true);
        return d.toElement();
    }

    private WorkoutElement transition(LeafDraft existing) {
        LeafDraft d = existing != null ? existing : new LeafDraft();
        d.type = BlockType.TRANSITION;
        d.transitionType = TransitionType.valueOf(next().value());
        if (d.durationSeconds == null && d.distanceMeters == null) d.durationSeconds = DEFAULT_TRANSITION_SECONDS;
        clauses(d, true);
        return d.toElement();
    }

    // ── Targets ────────────────────────────────────────────────────────────────

    private void kindAndTarget(LeafDraft d, boolean inSet) {
        NotationToken t = peek();
        if (t.isWord("P", "REST", "REC")) {
            index++;
            d.type = BlockType.PAUSE;
            return;
        }
        if (t.isWord("F", "FREE")) {
            index++;
            d.type = BlockType.FREE;
            return;
        }
        if (t.isWord("W", "WU", "C", "CD")) {
            index++;
            boolean warmup = t.isWord("W", "WU");
            d.type = warmup ? BlockType.WARMUP : BlockType.COOLDOWN;
            if (!target(d)) d.intensityTarget = warmup ? ZoneUtils.warmupPercent(sport) : ZoneUtils.cooldownPercent(sport);
            return;
        }
        if (t.isWord("HR", "FC", "BPM")) {
            throw errorAt(t, "Heart-rate targets are not supported: use a zone (Z2) or a % instead");
        }
        if (target(d)) {
            d.type = d.intensityStart != null ? BlockType.RAMP : inSet ? BlockType.INTERVAL : BlockType.STEADY;
        } else {
            d.type = BlockType.FREE;
        }
    }

    /** Reads an optional intensity target into {@code d}; false when none is present. */
    private boolean target(LeafDraft d) {
        if (peek().is(Type.ZONE)) {
            d.zoneTarget = next().value();
            return true;
        }
        if (!peek().is(Type.NUMBER)) return false;
        Type after = peek(1).type();
        boolean watts = peek(1).isWord("W");
        if (after != Type.PCT && after != Type.GT && after != Type.COLON && !watts) return false;

        if (after == Type.COLON) {
            paceTarget(d);
            return true;
        }
        NotationToken first = next();
        int start = intensity(first);
        if (peek().is(Type.PCT) && !peek(1).is(Type.GT)) {
            index++;
            d.intensityTarget = start;
            return true;
        }
        if (peek().isWord("W") && !peek(1).is(Type.GT)) {
            index++;
            d.intensityTarget = thresholds.wattsToPercent(start, first.position());
            return true;
        }
        if (peek().is(Type.PCT) || peek().isWord("W")) index++; // 60%>90% / 200W>250W
        expect(Type.GT, "Expected '%', 'W' or '>' after " + first.value());
        NotationToken second = expect(Type.NUMBER, "Expected the ramp end value");
        int end = intensity(second);
        if (peek().isWord("W")) {
            index++;
            start = thresholds.wattsToPercent(start, first.position());
            end = thresholds.wattsToPercent(end, second.position());
        } else {
            expect(Type.PCT, "Expected '%' or 'W' after the ramp end value");
        }
        d.intensityStart = start;
        d.intensityEnd = end;
        return true;
    }

    /** {@code 4:30/km}, {@code 1:45/100m}, or a pace ramp {@code 5:00>4:30/km}. */
    private void paceTarget(LeafDraft d) {
        NotationToken startToken = peek();
        int startPace = clock();
        Integer endPace = null;
        if (peek().is(Type.GT)) {
            index++;
            endPace = clock();
        }
        expect(Type.SLASH, "A pace needs '/km' or '/100m' (e.g. 4:30/km)");
        boolean perKm;
        if (peek().isWord("km")) {
            index++;
            perKm = true;
        } else if (peek().is(Type.NUMBER) && peek().value().equals("100") && peek(1).isWord("m")) {
            index += 2;
            perKm = false;
        } else {
            throw error("A pace needs '/km' or '/100m' (e.g. 4:30/km)");
        }
        int pos = startToken.position();
        int startPct = perKm ? thresholds.runPaceToPercent(startPace, pos) : thresholds.swimPaceToPercent(startPace, pos);
        if (endPace == null) {
            d.intensityTarget = startPct;
        } else {
            d.intensityStart = startPct;
            d.intensityEnd = perKm ? thresholds.runPaceToPercent(endPace, pos) : thresholds.swimPaceToPercent(endPace, pos);
        }
    }

    // ── Clauses ────────────────────────────────────────────────────────────────

    /** Reads extras into {@code d}. When not {@code strict}, an unknown word ends the extras instead of failing. */
    private void clauses(LeafDraft d, boolean strict) {
        while (true) {
            NotationToken t = peek();
            if (t.is(Type.AT)) {
                index++;
                d.cadenceTarget = integer(expect(Type.NUMBER, "Expected a cadence after '@' (e.g. @90)"), "Cadence");
            } else if (t.is(Type.IDENT) && STROKES.containsKey(t.value().toUpperCase(Locale.ROOT))) {
                index++;
                d.strokeType = STROKES.get(t.value().toUpperCase(Locale.ROOT));
            } else if (t.is(Type.PLUS) && peek(1).is(Type.IDENT)
                    && EQUIPMENT.containsKey(peek(1).value().toUpperCase(Locale.ROOT))) {
                index++;
                d.equipment.add(EQUIPMENT.get(next().value().toUpperCase(Locale.ROOT)));
            } else if (t.is(Type.SLASH)) {
                index++;
                d.sendOffSeconds = sendOff();
            } else if (t.is(Type.STRING)) {
                index++;
                if (!t.value().isBlank()) d.label = t.value();
            } else if (t.is(Type.DESCRIPTION)) {
                index++;
                if (!t.value().isBlank()) d.description = t.value();
            } else if (t.isWord("HR", "FC", "BPM")) {
                throw errorAt(t, "Heart-rate targets are not supported: use a zone (Z2) or a % instead");
            } else if (strict && t.is(Type.IDENT) && !isRepeatToken(t) && !t.isWord("r")) {
                throw errorAt(t, "Unknown word '" + t.value() + "'");
            } else {
                return;
            }
        }
    }

    private int sendOff() {
        if (peek().is(Type.NUMBER) && peek(1).is(Type.COLON)) return clock();
        NotationToken n = expect(Type.NUMBER, "Expected a send-off after '/' (e.g. /1:40 or /90s)");
        if (peek().isWord("s", "sec")) index++;
        return integer(n, "Send-off");
    }

    // ── Helpers ────────────────────────────────────────────────────────────────

    /** M:SS as seconds. */
    private int clock() {
        NotationToken minutes = expect(Type.NUMBER, "Expected a time like 4:30");
        expect(Type.COLON, "Expected ':' in a time like 4:30");
        NotationToken seconds = expect(Type.NUMBER, "Expected seconds in a time like 4:30");
        int s = integer(seconds, "Seconds");
        if (s >= 60 || seconds.value().length() != 2) throw errorAt(seconds, "Seconds must be written 00-59");
        int total = integer(minutes, "Minutes") * 60 + s;
        if (total <= 0) throw errorAt(minutes, "A time must be positive");
        return total;
    }

    private Integer amount(NotationToken number) {
        NotationToken unit = expect(Type.IDENT, "Expected a unit after " + number.value());
        double v = Double.parseDouble(number.value());
        return switch (unit.value().toLowerCase(Locale.ROOT)) {
            case "h" -> (int) Math.round(v * 3600);
            case "min", "mn" -> (int) Math.round(v * 60);
            case "s", "sec" -> (int) Math.round(v);
            default -> null;
        };
    }

    private int intensity(NotationToken t) {
        int v = (int) Math.round(Double.parseDouble(t.value()));
        if (v <= 0) throw errorAt(t, "Intensity must be positive");
        return v;
    }

    private int integer(NotationToken t, String what) {
        if (t.value().contains(".")) throw errorAt(t, what + " must be a whole number");
        return Integer.parseInt(t.value());
    }

    private static boolean isRepeatToken(NotationToken t) {
        return t.is(Type.STAR) || t.isWord("x");
    }

    private NotationToken peek() {
        return tokens.get(index);
    }

    private NotationToken peek(int ahead) {
        return tokens.get(Math.min(index + ahead, tokens.size() - 1));
    }

    private NotationToken next() {
        return tokens.get(index++);
    }

    private NotationToken expect(Type type, String message) {
        if (!peek().is(type)) throw error(message);
        return next();
    }

    private WorkoutNotationException error(String message) {
        return errorAt(peek(), message);
    }

    private WorkoutNotationException errorAt(NotationToken t, String message) {
        String found = t.is(Type.EOF) ? "end of text" : "'" + t.value() + "'";
        return new WorkoutNotationException(message + " (found " + found + " at position " + (t.position() + 1) + ")",
                t.position());
    }
}
