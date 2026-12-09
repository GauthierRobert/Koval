package com.koval.trainingplannerbackend.plan.notation;

import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.notation.NotationLineError;
import com.koval.trainingplannerbackend.training.notation.NotationText;
import com.koval.trainingplannerbackend.training.notation.NotationThresholds;
import com.koval.trainingplannerbackend.training.notation.WorkoutDraft;
import com.koval.trainingplannerbackend.training.notation.WorkoutNotationException;
import com.koval.trainingplannerbackend.training.notation.WorkoutSpecParser;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Reads a multi-week plan written as text: a {@code PLAN} header, named workouts ({@code @alias = …}),
 * then weeks ({@code W1 label}, {@code W2-W3 = W1}) with one line per day. The grammar is documented in
 * {@link com.koval.trainingplannerbackend.training.notation.NotationGrammar#PLAN}. Every line is
 * checked, so all errors come back at once.
 */
public final class PlanNotationParser {

    public static final int MAX_WEEKS = 52;

    private static final String WEEK_WORD = "(?:W|WEEK|S|SEM|SEMAINE)";
    private static final Pattern HEADER = Pattern.compile("(?i)^PLAN\\b\\s*:?\\s*(.*)$");
    private static final Pattern DESCRIPTION = Pattern.compile("(?i)^DESC(?:RIPTION)?\\b\\s*:?\\s*(.*)$");
    private static final Pattern ALIAS = Pattern.compile("^@([\\p{L}\\w-]+)\\s*=\\s*(.*)$");
    private static final Pattern ALIAS_REF = Pattern.compile("^@([\\p{L}\\w-]+)$");
    private static final Pattern WEEK = Pattern.compile(
            "(?i)^" + WEEK_WORD + "\\s*(\\d+)(?:\\s*-\\s*" + WEEK_WORD + "?\\s*(\\d+))?(?![\\d\\p{L}])\\s*(.*)$");
    private static final Pattern COPY = Pattern.compile("(?i)=\\s*" + WEEK_WORD + "\\s*(\\d+)\\s*$");
    private static final Pattern TSS = Pattern.compile("(?i)^tss\\s*:?\\s*(\\d+)$");
    private static final Pattern START = Pattern.compile("(?i)^(?:start\\s*:?\\s*)?(\\d{4}-\\d{2}-\\d{2})$");
    private static final Pattern DAY = Pattern.compile("(?i)^(\\p{L}+)\\b\\s*:?\\s*(.*)$");

    private static final Map<String, DayOfWeek> DAYS = buildDays();

    private final NotationThresholds thresholds;
    private final List<NotationLineError> errors = new ArrayList<>();
    private final Map<String, WorkoutDraft> workouts = new LinkedHashMap<>();
    private final Map<String, String> inlineKeys = new HashMap<>();
    private final Map<String, ParsedPlan.LibraryRef> libraryRefs = new LinkedHashMap<>();
    private final Map<String, Integer> aliasRefs = new LinkedHashMap<>();
    private final TreeMap<Integer, WeekDraft> weeks = new TreeMap<>();
    private List<Integer> currentWeeks = List.of();
    private String title;
    private SportType sport;
    private LocalDate startDate;
    private final StringBuilder description = new StringBuilder();

    private PlanNotationParser(NotationThresholds thresholds) {
        this.thresholds = thresholds;
    }

    public static ParsedPlan parse(String text, NotationThresholds thresholds) {
        PlanNotationParser p = new PlanNotationParser(thresholds);
        String[] lines = text == null ? new String[0] : NotationText.normalize(text).split("\n", -1);
        for (int i = 0; i < lines.length; i++) {
            String line = lines[i].trim();
            if (line.isEmpty() || line.startsWith("#") || line.startsWith("//")) continue;
            try {
                p.line(line, i + 1);
            } catch (WorkoutNotationException e) {
                p.errors.add(new NotationLineError(i + 1, e.getMessage()));
            }
        }
        return p.finish();
    }

    private void line(String line, int n) {
        Matcher m;
        if ((m = HEADER.matcher(line)).matches()) {
            header(m.group(1));
        } else if ((m = DESCRIPTION.matcher(line)).matches()) {
            if (!description.isEmpty()) description.append('\n');
            description.append(m.group(1).trim());
        } else if ((m = ALIAS.matcher(line)).matches()) {
            String key = "@" + m.group(1).toLowerCase(Locale.ROOT);
            if (workouts.containsKey(key)) throw fail("Workout " + key + " is already defined");
            workouts.put(key, WorkoutSpecParser.parse(m.group(2), n, sport, thresholds));
        } else if ((m = WEEK.matcher(line)).matches()) {
            week(m, n);
        } else if ((m = DAY.matcher(line)).matches() && DAYS.containsKey(m.group(1).toUpperCase(Locale.ROOT))) {
            day(DAYS.get(m.group(1).toUpperCase(Locale.ROOT)), m.group(2), n);
        } else {
            throw fail("Unrecognised line: expected PLAN, @alias = …, a week (W1) or a day (MON …)");
        }
    }

    private void header(String rest) {
        String[] fields = rest.split("\\|");
        title = fields[0].trim();
        if (title.isEmpty()) throw fail("The plan needs a title: PLAN My plan | BIKE");
        for (int i = 1; i < fields.length; i++) {
            String f = fields[i].trim();
            if (f.isEmpty()) continue;
            SportType s = WorkoutSpecParser.sport(f);
            Matcher start = START.matcher(f);
            if (s != null) {
                sport = s;
            } else if (start.matches()) {
                try {
                    startDate = LocalDate.parse(start.group(1));
                } catch (DateTimeParseException e) {
                    throw fail("Invalid start date '" + start.group(1) + "' (use YYYY-MM-DD)");
                }
            } else {
                throw fail("Unknown plan field '" + f + "': use a sport (BIKE, RUN, SWIM, BRICK) or start YYYY-MM-DD");
            }
        }
    }

    private void week(Matcher m, int n) {
        int from = Integer.parseInt(m.group(1));
        int to = m.group(2) != null ? Integer.parseInt(m.group(2)) : from;
        if (from < 1 || to < from || to > MAX_WEEKS) {
            currentWeeks = List.of();
            throw fail("Weeks must be between 1 and " + MAX_WEEKS + " (e.g. W1 or W2-W4)");
        }
        String rest = m.group(3).trim();
        Integer tss = null;
        int pipe = rest.indexOf('|');
        if (pipe >= 0) {
            for (String f : rest.substring(pipe + 1).split("\\|")) {
                Matcher t = TSS.matcher(f.trim());
                if (!t.matches()) throw fail("Unknown week field '" + f.trim() + "': use tss N");
                tss = Integer.parseInt(t.group(1));
            }
            rest = rest.substring(0, pipe).trim();
        }
        Integer copyOf = null;
        Matcher copy = COPY.matcher(rest);
        if (copy.find()) {
            copyOf = Integer.parseInt(copy.group(1));
            rest = rest.substring(0, copy.start()).trim();
        } else if (rest.contains("=")) {
            throw fail("Copy a week with '= W<n>' (e.g. W2-W3 = W1)");
        }
        WeekDraft source = copyOf != null ? weeks.get(copyOf) : null;
        if (copyOf != null && (source == null || (copyOf >= from && copyOf <= to))) {
            throw fail("W" + copyOf + " must be written above before it can be copied");
        }
        List<Integer> range = new ArrayList<>();
        for (int w = from; w <= to; w++) {
            WeekDraft week = weeks.computeIfAbsent(w, WeekDraft::new);
            if (source != null) week.copyFrom(source);
            if (!rest.isEmpty()) week.label = rest;
            if (tss != null) week.targetTss = tss;
            range.add(w);
        }
        currentWeeks = range;
    }

    private void day(DayOfWeek dow, String rest, int n) {
        if (currentWeeks.isEmpty()) throw fail("Write a week (W1 …) before its days");
        List<String> keys = new ArrayList<>();
        String notes = null;
        for (String raw : rest.split(";")) {
            String entry = raw.trim();
            String lower = entry.toLowerCase(Locale.ROOT);
            if (entry.isEmpty() || lower.equals("rest") || lower.equals("off") || lower.equals("repos")) continue;
            if (lower.startsWith("note:") || lower.startsWith("notes:")) {
                notes = entry.substring(entry.indexOf(':') + 1).trim();
                continue;
            }
            Matcher alias = ALIAS_REF.matcher(entry);
            if (alias.matches()) {
                String key = "@" + alias.group(1).toLowerCase(Locale.ROOT);
                aliasRefs.putIfAbsent(key, n);
                keys.add(key);
            } else if (lower.startsWith("lib:")) {
                String libTitle = entry.substring(4).trim().replaceAll("^[\"“]|[\"”]$", "").trim();
                if (libTitle.isEmpty()) throw fail("lib: needs the exact title of a workout of your library");
                String key = "lib:" + libTitle.toLowerCase(Locale.ROOT);
                libraryRefs.putIfAbsent(key, new ParsedPlan.LibraryRef(n, key, libTitle));
                keys.add(key);
            } else {
                WorkoutDraft draft = WorkoutSpecParser.parse(entry, n, sport, thresholds);
                String key = inlineKeys.computeIfAbsent(draft.dedupKey(), k -> "#" + (inlineKeys.size() + 1));
                workouts.putIfAbsent(key, draft);
                keys.add(key);
            }
        }
        for (int w : currentWeeks) weeks.get(w).add(dow, keys, notes);
    }

    private ParsedPlan finish() {
        if (title == null && errors.stream().noneMatch(e -> e.message().contains("title"))) {
            errors.add(new NotationLineError(0, "Start with a header line: PLAN <title> | <sport> | start YYYY-MM-DD"));
        }
        aliasRefs.forEach((key, line) -> {
            if (!workouts.containsKey(key)) {
                errors.add(new NotationLineError(line, "Unknown workout " + key + ": define it with " + key + " = …"));
            }
        });
        if (weeks.isEmpty()) errors.add(new NotationLineError(0, "The plan has no week: add W1 and its days"));
        if (workouts.isEmpty() && libraryRefs.isEmpty() && !weeks.isEmpty() && errors.isEmpty()) {
            errors.add(new NotationLineError(0, "The plan has no workout"));
        }
        errors.sort((a, b) -> Integer.compare(a.line(), b.line()));
        List<ParsedPlan.Week> weekList = weeks.values().stream().map(WeekDraft::toWeek).toList();
        int duration = weeks.isEmpty() ? 0 : weeks.lastKey();
        return new ParsedPlan(title, sport != null ? sport : inferSport(), startDate,
                description.isEmpty() ? null : description.toString(), workouts, libraryRefs,
                weekList, duration, errors);
    }

    /** One sport for all workouts → that sport; mixed → BRICK (multisport plan). */
    private SportType inferSport() {
        List<SportType> sports = workouts.values().stream().map(WorkoutDraft::sport).distinct().toList();
        return sports.size() == 1 ? sports.getFirst() : sports.isEmpty() ? SportType.CYCLING : SportType.BRICK;
    }

    private static WorkoutNotationException fail(String message) {
        return new WorkoutNotationException(message, -1);
    }

    private static Map<String, DayOfWeek> buildDays() {
        Map<String, DayOfWeek> m = new HashMap<>();
        String[][] names = {
                {"MON", "MONDAY", "LUN", "LUNDI"}, {"TUE", "TUESDAY", "MAR", "MARDI"},
                {"WED", "WEDNESDAY", "MER", "MERCREDI"}, {"THU", "THURSDAY", "JEU", "JEUDI"},
                {"FRI", "FRIDAY", "VEN", "VENDREDI"}, {"SAT", "SATURDAY", "SAM", "SAMEDI"},
                {"SUN", "SUNDAY", "DIM", "DIMANCHE"}};
        for (int i = 0; i < names.length; i++) {
            for (String name : names[i]) m.put(name, DayOfWeek.of(i + 1));
        }
        return Map.copyOf(m);
    }

    /** A week while its lines are read. */
    private static final class WeekDraft {
        final int number;
        String label;
        Integer targetTss;
        final Map<DayOfWeek, List<String>> days = new TreeMap<>();
        final Map<DayOfWeek, String> notes = new HashMap<>();

        WeekDraft(int number) {
            this.number = number;
        }

        void add(DayOfWeek dow, List<String> keys, String note) {
            days.computeIfAbsent(dow, d -> new ArrayList<>()).addAll(keys);
            if (note != null) notes.put(dow, note);
        }

        void copyFrom(WeekDraft source) {
            source.days.forEach((d, keys) -> days.put(d, new ArrayList<>(keys)));
            notes.putAll(source.notes);
            label = source.label;
            targetTss = source.targetTss;
        }

        ParsedPlan.Week toWeek() {
            List<ParsedPlan.Day> dayList = days.entrySet().stream()
                    .filter(e -> !e.getValue().isEmpty() || notes.containsKey(e.getKey()))
                    .map(e -> new ParsedPlan.Day(e.getKey(), List.copyOf(e.getValue()), notes.get(e.getKey())))
                    .toList();
            return new ParsedPlan.Week(number, label, targetTss, dayList);
        }
    }
}
