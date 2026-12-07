package com.koval.trainingplannerbackend.training.history;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.auth.threshold.ThresholdHistoryService;
import com.koval.trainingplannerbackend.auth.threshold.ThresholdSnapshot;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;

/**
 * Session analytics: TSS/IF computation, CTL/ATL/TSB load tracking, and PMC chart generation.
 */
@Service
public class AnalyticsService {

    // ~8.7×CTL time constant — older contributions to the EMA are <0.02% and effectively zero.
    static final int LOAD_HISTORY_WINDOW_DAYS = 365;

    /** User ids whose load recompute is postponed on this thread — see {@link #deferringLoadRecompute}. */
    private static final ThreadLocal<Set<String>> DEFERRED_USER_IDS = new ThreadLocal<>();

    private final CompletedSessionRepository sessionRepository;
    private final UserRepository userRepository;
    private final ThresholdHistoryService thresholdHistoryService;

    /**
     * A single data point in the Performance Management Chart (PMC), capturing daily
     * CTL (Chronic Training Load), ATL (Acute Training Load), TSB (Training Stress Balance),
     * daily TSS totals broken down by sport, and whether the point is predicted (forecast from
     * the athlete's pending scheduled workouts).
     */
    public record PmcDataPoint(LocalDate date, double ctl, double atl,
            double tsb, double dailyTss, Map<String, Double> sportTss, boolean predicted) {
    }

    public AnalyticsService(CompletedSessionRepository sessionRepository, UserRepository userRepository,
                            ThresholdHistoryService thresholdHistoryService) {
        this.sessionRepository = sessionRepository;
        this.userRepository = userRepository;
        this.thresholdHistoryService = thresholdHistoryService;
    }

    /**
     * Compute TSS and IF for a session against the user's thresholds valid on the session date
     * (see {@link SessionLoadCalculator} for the power → pace → heart rate → RPE precedence).
     * Leaves a session that already carries a TSS untouched.
     */
    public void computeAndAttachMetrics(CompletedSession session, User user) {
        if (user == null) return;
        if (session.getTotalDurationSeconds() <= 0 || session.getTss() != null) return;
        LocalDate date = session.getCompletedAt() != null ? session.getCompletedAt().toLocalDate() : null;
        computeAndAttachMetricsWith(session, thresholdHistoryService.thresholdsAt(user, date));
    }

    /** Same as {@link #computeAndAttachMetrics(CompletedSession, User)} with thresholds already resolved. */
    public void computeAndAttachMetricsWith(CompletedSession session, ThresholdSnapshot thresholds) {
        if (thresholds == null) return;
        if (session.getTotalDurationSeconds() <= 0 || session.getTss() != null) return;
        SessionLoadCalculator.estimate(session, thresholds).ifPresent(load -> {
            session.setIntensityFactor(Math.round(load.intensityFactor() * 1000.0) / 1000.0);
            session.setTss(Math.round(load.tss() * 10.0) / 10.0);
            session.setTssSource(load.source());
            session.setTssFromRpe(load.source() == TssSource.RPE);
        });
    }

    /** See {@link SessionLoadCalculator#loadDurationSeconds}. */
    static int loadDurationSeconds(CompletedSession session) {
        return SessionLoadCalculator.loadDurationSeconds(session);
    }

    /**
     * For each block where distanceMeters is 0, estimate distance from
     * durationSeconds × session-level avgSpeed.
     */
    public void computeBlockDistances(CompletedSession session) {
        if (session.getBlockSummaries() == null || session.getAvgSpeed() <= 0) return;

        session.setBlockSummaries(session.getBlockSummaries().stream()
                .map(b -> (b.distanceMeters() == null || b.distanceMeters() <= 0) && b.durationSeconds() > 0
                        ? new CompletedSession.BlockSummary(
                                b.label(), b.type(), b.durationSeconds(),
                                b.targetPower(), b.actualPower(), b.actualCadence(), b.actualHR(),
                                Math.round(b.durationSeconds() * session.getAvgSpeed() * 10.0) / 10.0)
                        : b)
                .toList());
    }

    /**
     * Recompute CTL/ATL/TSB via EMA from the user's recent sessions (every sport) and store the
     * final values on the User document. A no-op while a {@link #deferringLoadRecompute bulk import}
     * for the same user is running on this thread: the import recomputes once when it ends.
     */
    public void recomputeAndSaveUserLoad(String userId) {
        if (userId == null) return;
        Set<String> deferred = DEFERRED_USER_IDS.get();
        if (deferred != null && deferred.contains(userId)) return;

        LocalDate today = LocalDate.now();
        LocalDateTime windowStart = today.minusDays(LOAD_HISTORY_WINDOW_DAYS).atStartOfDay();
        List<CompletedSession> sessions = sessionRepository.findLoadInputsByUserIdSince(userId, windowStart);
        if (sessions.isEmpty())
            return;

        Map<LocalDate, Map<String, Double>> dailyTssMap = PmcCalculator.dailyTss(sessions, PmcSport.ALL);
        LocalDate firstDate = sessions.getFirst().getCompletedAt().toLocalDate();
        PmcCalculator.Load state = PmcCalculator.run(PmcCalculator.Load.ZERO, firstDate, today, dailyTssMap);

        // Targeted $set: never rewrites (or clobbers concurrent changes to) the rest of the user.
        userRepository.updateLoadMetrics(userId,
                PmcCalculator.round1(state.ctl()),
                PmcCalculator.round1(state.atl()),
                PmcCalculator.round1(state.tsb()));
    }

    /**
     * Run a bulk import for {@code userId}, skipping the per-session load recompute that every
     * session save triggers, then recompute once at the end. Turns an import of N activities
     * from N (or 2N) passes over a year of history into one.
     */
    public <T> T deferringLoadRecompute(String userId, Supplier<T> work) {
        Set<String> deferred = DEFERRED_USER_IDS.get();
        if (deferred == null) {
            deferred = new HashSet<>();
            DEFERRED_USER_IDS.set(deferred);
        }
        boolean outermost = deferred.add(userId);
        try {
            return work.get();
        } finally {
            if (outermost) {
                deferred.remove(userId);
                if (deferred.isEmpty()) DEFERRED_USER_IDS.remove();
                recomputeAndSaveUserLoad(userId);
            }
        }
    }

    /** PMC over every sport, actual sessions only. */
    public List<PmcDataPoint> generatePmc(String userId, LocalDate from, LocalDate to) {
        return generatePmc(userId, from, to, PmcSport.ALL);
    }

    /**
     * Generate PMC data points for the given date range from the completed sessions of
     * {@code sport} (swimming load uses CSS-based sTSS), including decay on rest days.
     */
    public List<PmcDataPoint> generatePmc(String userId, LocalDate from, LocalDate to, PmcSport sport) {
        return generatePmc(userId, from, to, sport, Map.of(), 0);
    }

    /**
     * PMC over [from, to] from completed sessions, followed by {@code forecastDays} predicted points
     * (to + 1 onwards, {@code predicted = true}) driven by {@code plannedDaily} — the planned TSS per
     * day and sport — continuing the EMA from the last actual day.
     */
    public List<PmcDataPoint> generatePmc(String userId, LocalDate from, LocalDate to, PmcSport sport,
                                          Map<LocalDate, Map<String, Double>> plannedDaily, int forecastDays) {
        LocalDateTime windowStart = from.minusDays(LOAD_HISTORY_WINDOW_DAYS).atStartOfDay();
        // No day after max(to, from - 1) is ever read (warm-up ends at from - 1, points and the
        // forecast start state end at to), and a session after it could only make startDate
        // later than 'from', which is clamped back to 'from' below — so those are not loaded.
        LocalDate lastDayRead = to.isAfter(from.minusDays(1)) ? to : from.minusDays(1);
        List<CompletedSession> sessions = sessionRepository.findLoadInputsByUserIdBetween(
                userId, windowStart, lastDayRead.plusDays(1).atStartOfDay());
        Map<LocalDate, Map<String, Double>> dailyTssMap = PmcCalculator.dailyTss(sessions, sport);

        // Start EMA from the earliest session or from 'from' date, whichever is earlier
        LocalDate startDate = sessions.isEmpty() ? from : sessions.getFirst().getCompletedAt().toLocalDate();
        if (from.isBefore(startDate)) startDate = from;

        // Warm up EMA before the requested window
        PmcCalculator.Load state = PmcCalculator.run(PmcCalculator.Load.ZERO, startDate, from.minusDays(1), dailyTssMap);
        List<PmcDataPoint> points = PmcCalculator.points(state, from, to, dailyTssMap, false);
        if (forecastDays <= 0) return points;

        PmcCalculator.Load atEnd = PmcCalculator.run(state, from, to, dailyTssMap);
        List<PmcDataPoint> result = new ArrayList<>(points);
        result.addAll(PmcCalculator.points(atEnd, to.plusDays(1), to.plusDays(forecastDays), plannedDaily, true));
        return result;
    }
}
