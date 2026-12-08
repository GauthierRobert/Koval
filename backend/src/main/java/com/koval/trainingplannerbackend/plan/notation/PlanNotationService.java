package com.koval.trainingplannerbackend.plan.notation;

import com.koval.trainingplannerbackend.goal.RaceGoalService;
import com.koval.trainingplannerbackend.plan.PlanDay;
import com.koval.trainingplannerbackend.plan.PlanWeek;
import com.koval.trainingplannerbackend.plan.TrainingPlan;
import com.koval.trainingplannerbackend.plan.TrainingPlanService;
import com.koval.trainingplannerbackend.training.TrainingService;
import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.notation.NotationLineError;
import com.koval.trainingplannerbackend.training.notation.TrainingNotationService;
import com.koval.trainingplannerbackend.training.notation.WorkoutDraft;
import com.koval.trainingplannerbackend.training.notation.dto.ImportedTraining;
import com.koval.trainingplannerbackend.training.notation.dto.WorkoutPreview;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Creates a multi-week plan from plan notation: previews it, then creates its new workouts and a
 * DRAFT plan in one all-or-nothing step (activation stays the usual separate step).
 */
@Service
public class PlanNotationService {

    private final TrainingNotationService notationService;
    private final TrainingService trainingService;
    private final TrainingPlanService planService;
    private final RaceGoalService goalService;

    public PlanNotationService(TrainingNotationService notationService, TrainingService trainingService,
                               TrainingPlanService planService, RaceGoalService goalService) {
        this.notationService = notationService;
        this.trainingService = trainingService;
        this.planService = planService;
        this.goalService = goalService;
    }

    public PlanPreviewResponse preview(String text, String userId) {
        ParsedPlan plan = PlanNotationParser.parse(text, notationService.thresholdsFor(userId));
        List<NotationLineError> errors = new ArrayList<>(plan.errors());
        Map<String, Training> library = resolveLibrary(plan, userId, errors);

        Map<String, WorkoutPreview> previews = new LinkedHashMap<>();
        plan.workouts().forEach((key, draft) ->
                previews.put(key, WorkoutPreview.of(draft, key, notationService.estimate(draft, userId))));
        library.forEach((key, t) ->
                previews.put(key, WorkoutPreview.existing(plan.libraryRefs().get(key).line(), key, t)));

        List<PlanPreviewResponse.WeekPreview> weeks = plan.weeks().stream()
                .map(w -> weekPreview(w, previews))
                .toList();
        errors.sort(Comparator.comparingInt(NotationLineError::line));
        return new PlanPreviewResponse(plan.title(), plan.sport().name(),
                plan.startDate() != null ? plan.startDate().toString() : null, plan.durationWeeks(),
                List.copyOf(previews.values()), weeks, errors, errors.isEmpty());
    }

    /** Creates the plan's new workouts and the DRAFT plan; nothing is kept when any step fails. */
    public PlanImportResponse create(String text, List<String> groupIds, String userId) {
        return create(text, groupIds, null, userId);
    }

    /** Same, with the plan linked to {@code goalId} (one of the caller's goals) when it is given. */
    public PlanImportResponse create(String text, List<String> groupIds, String goalId, String userId) {
        // Refused (403/404) before anything is created unless the goal is the caller's own.
        String linkedGoal = goalId == null || goalId.isBlank() ? null : goalService.getGoal(goalId, userId).id();
        ParsedPlan plan = PlanNotationParser.parse(text, notationService.thresholdsFor(userId));
        List<NotationLineError> errors = new ArrayList<>(plan.errors());
        Map<String, Training> library = resolveLibrary(plan, userId, errors);
        if (!errors.isEmpty()) {
            errors.sort(Comparator.comparingInt(NotationLineError::line));
            throw TrainingNotationService.invalid(errors);
        }

        List<String> keys = new ArrayList<>(plan.workouts().keySet());
        List<WorkoutDraft> drafts = keys.stream().map(plan.workouts()::get).toList();
        List<Training> created = notationService.createAll(drafts, groupIds, userId);
        Map<String, String> idByKey = new HashMap<>();
        for (int i = 0; i < keys.size(); i++) idByKey.put(keys.get(i), created.get(i).getId());
        library.forEach((key, t) -> idByKey.put(key, t.getId()));

        try {
            TrainingPlan draft = toPlan(plan, idByKey);
            draft.setGoalRaceId(linkedGoal);
            TrainingPlan saved = planService.createPlan(draft, userId);
            int planned = saved.getWeeks().stream().flatMap(w -> w.getDays().stream())
                    .mapToInt(d -> d.getTrainingIds().size()).sum();
            return new PlanImportResponse(saved.getId(), saved.getTitle(), saved.getSportType().name(),
                    saved.getDurationWeeks(), planned, created.stream().map(ImportedTraining::from).toList());
        } catch (RuntimeException e) {
            notationService.deleteQuietly(created);
            throw e;
        }
    }

    private static TrainingPlan toPlan(ParsedPlan parsed, Map<String, String> idByKey) {
        TrainingPlan plan = new TrainingPlan();
        plan.setTitle(parsed.title());
        plan.setDescription(parsed.description());
        plan.setSportType(parsed.sport());
        plan.setStartDate(parsed.startDate());
        plan.setDurationWeeks(parsed.durationWeeks());
        Map<Integer, ParsedPlan.Week> byNumber = new HashMap<>();
        parsed.weeks().forEach(w -> byNumber.put(w.weekNumber(), w));

        List<PlanWeek> weeks = new ArrayList<>();
        for (int n = 1; n <= parsed.durationWeeks(); n++) {
            PlanWeek week = new PlanWeek();
            week.setWeekNumber(n);
            ParsedPlan.Week source = byNumber.get(n);
            if (source != null) {
                week.setLabel(source.label());
                week.setTargetTss(source.targetTss());
                for (ParsedPlan.Day d : source.days()) {
                    PlanDay day = new PlanDay();
                    day.setDayOfWeek(d.dayOfWeek());
                    day.setNotes(d.notes());
                    day.setTrainingIds(new ArrayList<>(d.workoutKeys().stream().map(idByKey::get).toList()));
                    week.getDays().add(day);
                }
            }
            weeks.add(week);
        }
        plan.setWeeks(weeks);
        return plan;
    }

    /**
     * Finds each {@code lib:"Title"} in the caller's library (title match ignoring case; the most
     * recent wins when several share it). Missing titles are added to {@code errors}.
     */
    private Map<String, Training> resolveLibrary(ParsedPlan plan, String userId, List<NotationLineError> errors) {
        if (plan.libraryRefs().isEmpty()) return Map.of();
        List<Training> mine = trainingService.listTrainingHeadersByUser(userId);
        Map<String, Training> found = new LinkedHashMap<>();
        for (ParsedPlan.LibraryRef ref : plan.libraryRefs().values()) {
            Optional<Training> match = mine.stream()
                    .filter(t -> t.getTitle() != null && t.getTitle().trim().equalsIgnoreCase(ref.title()))
                    .max(Comparator.comparing(Training::getCreatedAt, Comparator.nullsFirst(LocalDateTime::compareTo)));
            if (match.isPresent()) {
                found.put(ref.key(), match.get());
            } else {
                errors.add(new NotationLineError(ref.line(), "No workout titled \"" + ref.title() + "\" in your library"));
            }
        }
        return found;
    }

    private static PlanPreviewResponse.WeekPreview weekPreview(ParsedPlan.Week w, Map<String, WorkoutPreview> previews) {
        int tss = 0;
        List<PlanPreviewResponse.DayPreview> days = new ArrayList<>();
        for (ParsedPlan.Day d : w.days()) {
            List<String> titles = new ArrayList<>();
            for (String key : d.workoutKeys()) {
                WorkoutPreview p = previews.get(key);
                titles.add(p != null ? p.title() : key);
                if (p != null && p.estimatedTss() != null) tss += p.estimatedTss();
            }
            days.add(new PlanPreviewResponse.DayPreview(d.dayOfWeek().name(), titles, d.notes()));
        }
        return new PlanPreviewResponse.WeekPreview(w.weekNumber(), w.label(), w.targetTss(), tss, days);
    }
}
