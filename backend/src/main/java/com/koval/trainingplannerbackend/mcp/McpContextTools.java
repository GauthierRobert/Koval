package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRole;
import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.coach.AthleteAccessService;
import com.koval.trainingplannerbackend.coach.ScheduledWorkout;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutService;
import com.koval.trainingplannerbackend.config.Provenance;
import com.koval.trainingplannerbackend.context.AthleteContext;
import com.koval.trainingplannerbackend.context.CoachContext;
import com.koval.trainingplannerbackend.context.ContextService;
import com.koval.trainingplannerbackend.context.ContextService.ContextEntry;
import com.koval.trainingplannerbackend.context.ContextService.MyContext;
import com.koval.trainingplannerbackend.goal.RaceGoalService;
import com.koval.trainingplannerbackend.plan.TrainingPlan;
import com.koval.trainingplannerbackend.plan.TrainingPlanService;
import com.koval.trainingplannerbackend.training.TrainingRepository;
import com.koval.trainingplannerbackend.training.history.AnalyticsService;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.zone.Zone;
import com.koval.trainingplannerbackend.training.zone.ZoneSystem;
import com.koval.trainingplannerbackend.training.zone.ZoneSystemService;
import com.koval.trainingplannerbackend.training.zone.ZoneUtils;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Future;
import java.util.stream.Collectors;

/**
 * Consolidated context adapter. {@code getAthleteContext} replaces a chain of snapshot tools
 * (profile, current form, recent sessions, upcoming week, goals, active plan) plus the stored
 * coach/athlete context, returning everything an LLM needs to reason about an athlete in one
 * call. The two write tools persist context captured during onboarding.
 */
@Service
public class McpContextTools {

    private static final int RECENT_SESSION_DAYS = 14;
    private static final int SCHEDULE_LOOKAHEAD_DAYS = 7;

    private final UserService userService;
    private final RaceGoalService raceGoalService;
    private final CompletedSessionRepository sessionRepository;
    private final ScheduledWorkoutService scheduledWorkoutService;
    private final TrainingRepository trainingRepository;
    private final TrainingPlanService planService;
    private final ContextService contextService;
    private final AnalyticsService analyticsService;
    private final ZoneSystemService zoneSystemService;
    private final McpAccessResolver accessResolver;

    public McpContextTools(UserService userService,
                           RaceGoalService raceGoalService,
                           CompletedSessionRepository sessionRepository,
                           ScheduledWorkoutService scheduledWorkoutService,
                           TrainingRepository trainingRepository,
                           TrainingPlanService planService,
                           ContextService contextService,
                           AnalyticsService analyticsService,
                           ZoneSystemService zoneSystemService,
                           McpAccessResolver accessResolver) {
        this.userService = userService;
        this.raceGoalService = raceGoalService;
        this.sessionRepository = sessionRepository;
        this.scheduledWorkoutService = scheduledWorkoutService;
        this.trainingRepository = trainingRepository;
        this.planService = planService;
        this.contextService = contextService;
        this.analyticsService = analyticsService;
        this.zoneSystemService = zoneSystemService;
        this.accessResolver = accessResolver;
    }

    @Tool(description = "Load everything you need to reason about an athlete in ONE call. Omit "
            + "athleteId to load your own context; pass an athleteId to load a coached athlete's "
            + "(requires COACH role and a coaching relationship). Returns identity + reference "
            + "values (FTP, weight, threshold pace, swim CSS, LTHR, max HR), current training load (CTL=fitness, "
            + "ATL=fatigue, TSB=form), upcoming race goals, the last ~2 weeks of completed "
            + "sessions, the next 7 days of scheduled workouts, the active plan's current week, "
            + "the athlete's zone systems (each sport's intensity zones with full %% bounds, the "
            + "default flagged), Koval's built-in zones used when a sport has no default "
            + "(defaultZones: power/pace and heart rate per sport, with each zone's target %%), "
            + "and the stored context: the athlete's self-described "
            + "preferences/habits, plus — when you are the coach — your coaching philosophy and "
            + "your private notes about this athlete. The zone bounds plus the reference values "
            + "let you classify any power/pace/HR value yourself. Prefer this over calling "
            + "profile/sessions/goals/schedule/zone-list tools separately.")
    public AthleteContextPayload getAthleteContext(
            @ToolParam(required = false, description = "Coached athlete's user ID. Omit/null to load your own context.")
            String athleteId) {
        AthleteAccessService.ResolvedSubject resolved = accessResolver.resolve(athleteId);
        String callerId = resolved.callerId();
        String subjectId = resolved.subjectId();
        boolean coachView = resolved.coachView();

        User subject = userService.getUserById(subjectId);
        LocalDate today = LocalDate.now();

        // The reads below are independent of one another: run them concurrently (blocking Mongo
        // I/O on virtual threads), then assemble the payload exactly as a sequential run would.
        try (ParallelReads reads = new ParallelReads()) {
            Future<List<McpHistoryTools.SessionSummary>> recentSessions = reads.fork(() -> sessionRepository
                    .findSessionSummariesByUserIdAndCompletedAtBetween(subjectId,
                            LocalDateTime.of(today.minusDays(RECENT_SESSION_DAYS), LocalTime.MIN),
                            LocalDateTime.of(today, LocalTime.MAX))
                    .stream()
                    .map(McpHistoryTools.SessionSummary::from)
                    .toList());

            Future<List<McpGoalTools.GoalSummary>> goals = reads.fork(() ->
                    raceGoalService.getGoalsForAthlete(subjectId).stream()
                            .map(McpGoalTools.GoalSummary::from)
                            .toList());

            Future<List<McpSchedulingTools.ScheduleSummary>> upcoming = reads.fork(() -> {
                List<ScheduledWorkout> scheduled = scheduledWorkoutService.getAthleteSchedule(
                        subjectId, today, today.plusDays(SCHEDULE_LOOKAHEAD_DAYS));
                Map<String, String> titles = batchResolveTitles(scheduled);
                return scheduled.stream()
                        .map(sw -> McpSchedulingTools.ScheduleSummary.from(
                                sw, titles.getOrDefault(sw.getTrainingId(), "Unknown")))
                        .toList();
            });

            Future<ActivePlanInfo> activePlan = reads.fork(() -> findActivePlan(subjectId));

            Future<List<ZoneSystemView>> zoneSystems = reads.fork(() -> resolveZoneSystems(subjectId));

            Future<Map<String, String>> athleteContext = reads.fork(() ->
                    contextService.getAthleteSelfContext(subjectId)
                            .map(AthleteContext::getSections).orElse(null));

            Future<Map<String, String>> coachAboutAthlete = null;
            Future<Map<String, String>> coachPhilosophy = null;
            if (coachView) {
                // The calling coach's own philosophy + their private context about this athlete.
                // The coaching relationship was verified by accessResolver.resolve above.
                coachPhilosophy = reads.fork(() -> contextService.getCoachPhilosophy(callerId)
                        .map(CoachContext::getSections).orElse(null));
                coachAboutAthlete = reads.fork(() -> contextService.getCoachPrivateContext(callerId, subjectId)
                        .map(ContextEntry::sections).orElse(null));
            } else if (subject.getRole() == UserRole.COACH) {
                coachPhilosophy = reads.fork(() -> contextService.getCoachPhilosophy(subjectId)
                        .map(CoachContext::getSections).orElse(null));
            }

            Future<TrainingLoad> trainingLoad = reads.fork(() -> currentTrainingLoad(subjectId, today, subject));

            // Joined in the order the reads used to run, so the first failure is the one reported.
            List<McpHistoryTools.SessionSummary> recentSessionsValue = ParallelReads.join(recentSessions);
            List<McpGoalTools.GoalSummary> goalsValue = ParallelReads.join(goals);
            List<McpSchedulingTools.ScheduleSummary> upcomingValue = ParallelReads.join(upcoming);
            ActivePlanInfo activePlanValue = ParallelReads.join(activePlan);
            List<ZoneSystemView> zoneSystemsValue = ParallelReads.join(zoneSystems);
            Map<String, String> athleteContextValue = ParallelReads.join(athleteContext);
            Map<String, String> coachPhilosophyValue = coachPhilosophy != null ? ParallelReads.join(coachPhilosophy) : null;
            Map<String, String> coachAboutAthleteValue = coachAboutAthlete != null ? ParallelReads.join(coachAboutAthlete) : null;
            TrainingLoad trainingLoadValue = ParallelReads.join(trainingLoad);

            return new AthleteContextPayload(
                    Subject.from(subject),
                    trainingLoadValue,
                    goalsValue,
                    recentSessionsValue,
                    upcomingValue,
                    activePlanValue,
                    zoneSystemsValue,
                    DEFAULT_ZONES,
                    athleteContextValue,
                    coachAboutAthleteValue,
                    coachPhilosophyValue);
        }
    }

    /**
     * Gather every zone system that governs the subject's training: the ones they own (self-coached
     * athletes / coaches), the ones inherited from their coaches and from their club coaches.
     * Deduped by id, owned first — the same list as {@code GET /api/zones/my-zones}.
     * Each view carries the full zone bounds so the caller can classify a measured value against
     * the subject's reference values without a separate lookup.
     */
    /** Koval's built-in zone tables ({@link ZoneUtils#allDefaults()}), the same for everyone. */
    private static final List<ZoneSystemView> DEFAULT_ZONES = ZoneUtils.allDefaults().stream()
            .map(ZoneSystemView::from).toList();

    private List<ZoneSystemView> resolveZoneSystems(String subjectId) {
        return zoneSystemService.getAccessibleZoneSystems(subjectId).stream()
                .map(ZoneSystemView::from).toList();
    }

    @Tool(description = "Save YOUR own context as structured sections (section title → markdown). "
            + "Athletes: persist your self-context (availability, habits, how you want to be "
            + "trained, current status). Coaches: persist your coaching philosophy (how you train "
            + "athletes). Replaces your previously stored context. Typically called at the end of "
            + "onboarding. The matching section titles from the onboarding template are recommended.")
    public MyContext updateMyContext(
            @ToolParam(description = "Section title → markdown content. E.g. {\"Weekly availability\": "
                    + "\"8-10h/week, rest Mondays\", \"Voice\": \"terse, French\"}.")
            Map<String, String> sections) {
        return contextService.upsertMyContext(
                SecurityUtils.getCurrentUserId(), sections, Provenance.mcp());
    }

    @Tool(description = "Save your PRIVATE coaching context about a specific athlete you manage "
            + "(section title → markdown). This is visible only to you (the coach), never to the "
            + "athlete, and is folded into getAthleteContext when you load that athlete. Use it to "
            + "record how you intend to coach this individual. Requires a coaching relationship.")
    public ContextEntry setAthleteCoachingContext(
            @ToolParam(description = "Coached athlete's user ID") String athleteId,
            @ToolParam(description = "Section title → markdown content describing your plan for this athlete")
            Map<String, String> sections) {
        String coachId = accessResolver.resolve(athleteId).callerId();
        AthleteContext saved = contextService.upsertCoachAthleteContext(
                coachId, athleteId, sections, Provenance.mcp());
        return ContextEntry.from(saved);
    }

    /**
     * Compute CTL/ATL/TSB live as of today (with rest-day decay) rather than reading the
     * cached values on the User document. The cached fields are only refreshed when a session
     * is logged/imported or a workout is scheduled, so they go stale on rest days — this keeps
     * the context tool consistent with the live PMC tool ({@code getPmcData}).
     */
    private TrainingLoad currentTrainingLoad(String subjectId, LocalDate today, User subject) {
        List<AnalyticsService.PmcDataPoint> pmc = analyticsService.generatePmc(subjectId, today, today);
        if (pmc.isEmpty()) {
            return new TrainingLoad(subject.getCtl(), subject.getAtl(), subject.getTsb());
        }
        AnalyticsService.PmcDataPoint point = pmc.getLast();
        return new TrainingLoad(point.ctl(), point.atl(), point.tsb());
    }

    private ActivePlanInfo findActivePlan(String userId) {
        return planService.findActivePlan(userId)
                .map(p -> new ActivePlanInfo(
                        p.getId(), p.getTitle(),
                        p.getStatus().name(),
                        computeCurrentWeek(p.getStartDate()),
                        p.getDurationWeeks()))
                .orElse(null);
    }

    private static int computeCurrentWeek(LocalDate startDate) {
        if (startDate == null) return 0;
        long daysSinceStart = LocalDate.now().toEpochDay() - startDate.toEpochDay();
        if (daysSinceStart < 0) return 0;
        return (int) (daysSinceStart / 7) + 1;
    }

    private Map<String, String> batchResolveTitles(List<ScheduledWorkout> workouts) {
        Set<String> trainingIds = workouts.stream()
                .map(ScheduledWorkout::getTrainingId)
                .filter(id -> id != null && !id.isBlank())
                .collect(Collectors.toSet());
        if (trainingIds.isEmpty()) return Map.of();
        Map<String, String> titles = new HashMap<>(trainingIds.size());
        // Block-free projection: only the titles are needed here.
        for (Training t : trainingRepository.findSummariesByIdIn(trainingIds)) {
            titles.put(t.getId(), t.getTitle());
        }
        return titles;
    }

    public record AthleteContextPayload(
            Subject subject,
            TrainingLoad trainingLoad,
            List<McpGoalTools.GoalSummary> goals,
            List<McpHistoryTools.SessionSummary> recentSessions,
            List<McpSchedulingTools.ScheduleSummary> upcomingSchedule,
            ActivePlanInfo activePlan,
            List<ZoneSystemView> zoneSystems,
            List<ZoneSystemView> defaultZones,
            Map<String, String> athleteContext,
            Map<String, String> coachContextAboutAthlete,
            Map<String, String> coachPhilosophy) {}

    /**
     * A zone system as seen in athlete context: identity, the reference metric it is scaled
     * against, whether it is the sport default, and the full ordered zone bounds.
     */
    public record ZoneSystemView(String id, String name, String sportType, String referenceType,
                                 String referenceName, String referenceUnit, boolean isDefault,
                                 List<Zone> zones) {
        static ZoneSystemView from(ZoneSystem zs) {
            return new ZoneSystemView(
                    zs.getId(), zs.getName(),
                    zs.getSportType() != null ? zs.getSportType().name() : null,
                    zs.getReferenceType() != null ? zs.getReferenceType().name() : null,
                    zs.getReferenceName(), zs.getReferenceUnit(),
                    Boolean.TRUE.equals(zs.getDefaultForSport()),
                    zs.getZones() != null ? zs.getZones() : List.of());
        }
    }

    public record Subject(String id, String alias, String role, Integer ftp, Integer weightKg,
                          Integer functionalThresholdPace, Integer criticalSwimSpeed,
                          Integer pace5k, Integer pace10k, Integer lthr, Integer maxHr) {
        static Subject from(User u) {
            return new Subject(u.getId(), u.getAlias(),
                    u.getRole() != null ? u.getRole().name() : null,
                    u.getFtp(), u.getWeightKg(),
                    u.getFunctionalThresholdPace(), u.getCriticalSwimSpeed(),
                    u.getPace5k(), u.getPace10k(), u.getLthr(), u.getMaxHr());
        }
    }

    public record TrainingLoad(Double ctl, Double atl, Double tsb) {}

    public record ActivePlanInfo(String planId, String title, String status, int currentWeek,
                                 int durationWeeks) {}
}
