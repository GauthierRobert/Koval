package com.koval.trainingplannerbackend.plan.ai;

import com.koval.trainingplannerbackend.config.RequestRateLimiter;
import com.koval.trainingplannerbackend.config.exceptions.ExternalServiceException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.goal.RaceGoalResponse;
import com.koval.trainingplannerbackend.goal.RaceGoalService;
import com.koval.trainingplannerbackend.plan.notation.PlanNotationService;
import com.koval.trainingplannerbackend.training.notation.TrainingNotationService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * "Generate a plan with AI": one model call turns the questionnaire answers into plan notation, which
 * is previewed like a pasted text. Nothing is created here: the athlete reviews the text in the
 * plan-from-text dialog and creates it from there.
 */
@Service
public class PlanGenerationService {

    static final String RATE_BUCKET = "plan-ai-generate";
    static final int MAX_PER_DAY = 10;

    private static final Pattern CODE_BLOCK = Pattern.compile("```[\\w-]*[ \\t]*\\R(.*?)```", Pattern.DOTALL);
    /** A {@code | tss N} field on a week line ({@code W3 Build | tss 420}, {@code W2-W4 = W1 | tss 400}). */
    private static final Pattern WEEK_TSS = Pattern.compile(
            "(?im)^(\\s*(?:W|WEEK|S|SEM|SEMAINE)\\s*\\d+(?![\\d\\p{L}])[^\\n|]*?)\\s*\\|\\s*tss\\s*:?\\s*\\d+[ \\t]*(?=\\r?$)");

    private final PlanTextGenerator generator;
    private final PlanNotationService planNotationService;
    private final TrainingNotationService notationService;
    private final RaceGoalService goalService;
    private final RequestRateLimiter rateLimiter;
    private final Clock clock;

    @Autowired // the other constructor is for tests (fixed clock)
    public PlanGenerationService(PlanTextGenerator generator, PlanNotationService planNotationService,
                                 TrainingNotationService notationService, RaceGoalService goalService,
                                 RequestRateLimiter rateLimiter) {
        this(generator, planNotationService, notationService, goalService, rateLimiter, Clock.systemDefaultZone());
    }

    PlanGenerationService(PlanTextGenerator generator, PlanNotationService planNotationService,
                          TrainingNotationService notationService, RaceGoalService goalService,
                          RequestRateLimiter rateLimiter, Clock clock) {
        this.generator = generator;
        this.planNotationService = planNotationService;
        this.notationService = notationService;
        this.goalService = goalService;
        this.rateLimiter = rateLimiter;
        this.clock = clock;
    }

    public PlanGenerationResponse generate(PlanGenerationRequest request, String userId) {
        LocalDate start = request.startDate().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        validate(request, start);
        // Refused (403/404) unless the goal is the caller's own.
        RaceGoalResponse goal = request.goalId() == null || request.goalId().isBlank()
                ? null : goalService.getGoal(request.goalId(), userId);
        rateLimiter.check(RATE_BUCKET, userId, MAX_PER_DAY, Duration.ofDays(1));

        String answer = generator.generate(PlanGenerationPrompts.system(), PlanGenerationPrompts.user(
                request, goal, start, notationService.thresholdsFor(userId), LocalDate.now(clock)));
        Split split = split(answer);
        String text = withoutWeekTargets(split.text());
        return new PlanGenerationResponse(text, split.explanation(),
                planNotationService.preview(text, userId), goal == null ? null : goal.id());
    }

    private static void validate(PlanGenerationRequest r, LocalDate start) {
        if (r.raceDate() == null) return;
        if (r.raceDate().isBefore(start)) {
            throw new ValidationException("The race date is before the start of the plan", "RACE_BEFORE_PLAN");
        }
        if (r.raceDate().isAfter(start.plusWeeks(r.durationWeeks()).minusDays(1))) {
            throw new ValidationException("The race date is after the end of the plan", "RACE_AFTER_PLAN");
        }
    }

    /** The plan text (the first code block, or the whole answer when it starts with PLAN) and what follows it. */
    static Split split(String answer) {
        String text = answer == null ? "" : answer.strip();
        Matcher m = CODE_BLOCK.matcher(text);
        if (m.find()) {
            return new Split(m.group(1).strip(), text.substring(m.end()).strip());
        }
        if (text.regionMatches(true, 0, "PLAN ", 0, 5)) {
            return new Split(text, "");
        }
        throw new ExternalServiceException("Plan generation", "the answer contained no plan");
    }

    /**
     * Drops the weekly TSS targets the model wrote. It cannot add up Koval's per-workout estimates, so
     * its targets drift from the load of the sessions it planned (and the week bar shows a gap that
     * isn't there). The athlete sets targets afterwards if they want some.
     */
    static String withoutWeekTargets(String text) {
        return WEEK_TSS.matcher(text).replaceAll("$1");
    }

    record Split(String text, String explanation) {
    }
}
