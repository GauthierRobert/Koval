package com.koval.trainingplannerbackend.training.history;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.training.metrics.TssCalculator;
import com.koval.trainingplannerbackend.training.model.SportType;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalDouble;
import java.util.Set;
import java.util.function.Supplier;
import java.util.stream.Collectors;

/**
 * Session analytics: TSS/IF computation, CTL/ATL/TSB load tracking, and PMC chart generation.
 */
@Service
public class AnalyticsService {

    private static final int CTL_TIME_CONSTANT = 42;
    private static final int ATL_TIME_CONSTANT = 7;
    private static final double K_CTL = 1.0 - Math.exp(-1.0 / CTL_TIME_CONSTANT);
    private static final double K_ATL = 1.0 - Math.exp(-1.0 / ATL_TIME_CONSTANT);

    // ~8.7×CTL_TIME_CONSTANT — older contributions to the EMA are <0.02% and effectively zero.
    private static final int LOAD_HISTORY_WINDOW_DAYS = 365;

    /** User ids whose load recompute is postponed on this thread — see {@link #deferringLoadRecompute}. */
    private static final ThreadLocal<Set<String>> DEFERRED_USER_IDS = new ThreadLocal<>();

    private final CompletedSessionRepository sessionRepository;
    private final UserRepository userRepository;

    /**
     * A single data point in the Performance Management Chart (PMC), capturing daily
     * CTL (Chronic Training Load), ATL (Acute Training Load), TSB (Training Stress Balance),
     * daily TSS totals broken down by sport, and whether the point is predicted.
     */
    public record PmcDataPoint(LocalDate date, double ctl, double atl,
            double tsb, double dailyTss, Map<String, Double> sportTss, boolean predicted) {
    }

    public AnalyticsService(CompletedSessionRepository sessionRepository, UserRepository userRepository) {
        this.sessionRepository = sessionRepository;
        this.userRepository = userRepository;
    }

    /**
     * Compute TSS and IF for a session using sport-type-appropriate formulas:
     * - CYCLING: power-based TSS using FTP
     * - RUNNING: speed-based rTSS using functionalThresholdPace
     * - SWIMMING: speed-based sTSS using criticalSwimSpeed
     */
    public void computeAndAttachMetrics(CompletedSession session, User user) {
        if (user == null) return;
        if (session.getTotalDurationSeconds() <= 0) return;
        if (session.getTss() != null) return;

        SportType sport = SportType.fromString(session.getSportType());
        OptionalDouble ifOpt = computeIntensityFactor(session, user, sport);

        if (ifOpt.isEmpty() || ifOpt.getAsDouble() <= 0) {
            applyRpeFallback(session);
            return;
        }

        applyComputedMetrics(session, ifOpt.getAsDouble());
    }

    private void applyRpeFallback(CompletedSession session) {
        if (session.getRpe() != null && session.getRpe() > 0) {
            double intensity = TssCalculator.intensityFactorFromRpe(session.getRpe());
            double tss = TssCalculator.computeTss(loadDurationSeconds(session), intensity);
            session.setIntensityFactor(Math.round(intensity * 1000.0) / 1000.0);
            session.setTss(Math.round(tss * 10.0) / 10.0);
            session.setTssFromRpe(true);
        }
    }

    private void applyComputedMetrics(CompletedSession session, double intensityFactor) {
        double tss = TssCalculator.computeTss(loadDurationSeconds(session), intensityFactor);
        session.setIntensityFactor(Math.round(intensityFactor * 1000.0) / 1000.0);
        session.setTss(Math.round(tss * 10.0) / 10.0);
        session.setTssFromRpe(false);
    }

    /**
     * Duration to attribute physiological load to. Prefers moving time (excludes pauses)
     * so red-light/photo-stop minutes don't inflate TSS; falls back to elapsed when the
     * source didn't supply moving time.
     */
    static int loadDurationSeconds(CompletedSession session) {
        Integer moving = session.getMovingTimeSeconds();
        return moving != null && moving > 0 ? moving : session.getTotalDurationSeconds();
    }

    private OptionalDouble computeIntensityFactor(CompletedSession session, User user, SportType sport) {
        return switch (sport) {
            case CYCLING -> {
                int ftp = orZero(user.getFtp());
                double power = effectivePower(session);
                yield (ftp > 0 && power > 0)
                        ? OptionalDouble.of(power / (double) ftp)
                        : OptionalDouble.empty();
            }
            case RUNNING -> {
                int ftPaceSec = orZero(user.getFunctionalThresholdPace());
                double speed = effectivePaceSpeed(session);
                yield (ftPaceSec > 0 && speed > 0)
                        ? OptionalDouble.of(speed / (1000.0 / ftPaceSec))
                        : OptionalDouble.empty();
            }
            case SWIMMING -> {
                int cssSec = orZero(user.getCriticalSwimSpeed());
                double speed = effectivePaceSpeed(session);
                yield (cssSec > 0 && speed > 0)
                        ? OptionalDouble.of(speed / (100.0 / cssSec))
                        : OptionalDouble.empty();
            }
            case BRICK -> {
                int ftp = orZero(user.getFtp());
                double power = effectivePower(session);
                if (ftp > 0 && power > 0) {
                    yield OptionalDouble.of(power / (double) ftp);
                }
                int ftPaceSec = orZero(user.getFunctionalThresholdPace());
                double speed = effectivePaceSpeed(session);
                yield (ftPaceSec > 0 && speed > 0)
                        ? OptionalDouble.of(speed / (1000.0 / ftPaceSec))
                        : OptionalDouble.empty();
            }
        };
    }

    /**
     * Prefer Normalized Power (NP) when available — IF = NP / FTP is the
     * Coggan definition. Falls back to elapsed-time average power only when
     * no FIT-derived NP exists (e.g. manually-added sessions, legacy data).
     */
    private static double effectivePower(CompletedSession session) {
        Double np = session.getNormalizedPower();
        if (np != null && np > 0) return np;
        return session.getAvgPower();
    }

    /**
     * Use the session's normalized speed (NGP/NSS computed from FIT samples) when available;
     * fall back to raw average speed. Normalized values weight harder intervals and account
     * for grade, so they better reflect physiological cost than the elapsed-time average.
     */
    private static double effectivePaceSpeed(CompletedSession session) {
        Double ns = session.getNormalizedSpeed();
        if (ns != null && ns > 0) return ns;
        return session.getAvgSpeed();
    }

    private static int orZero(Integer val) {
        return Optional.ofNullable(val).orElse(0);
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
     * Recompute CTL/ATL/TSB via EMA from the user's recent sessions and store the final values
     * on the User document. A no-op while a {@link #deferringLoadRecompute bulk import} for the
     * same user is running on this thread: the import recomputes once when it ends.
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

        Map<LocalDate, Map<String, Double>> dailyTssMap = buildDailyTssMap(sessions);
        LocalDate firstDate = sessions.getFirst().getCompletedAt().toLocalDate();
        EmaState state = runEma(new EmaState(0, 0), firstDate, today, dailyTssMap);

        // Targeted $set: never rewrites (or clobbers concurrent changes to) the rest of the user.
        userRepository.updateLoadMetrics(userId,
                Math.round(state.ctl() * 10.0) / 10.0,
                Math.round(state.atl() * 10.0) / 10.0,
                Math.round((state.ctl() - state.atl()) * 10.0) / 10.0);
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

    /**
     * Generate PMC data points for the given date range, including decay on rest
     * days.
     */
    public List<PmcDataPoint> generatePmc(String userId, LocalDate from, LocalDate to) {
        LocalDateTime windowStart = from.minusDays(LOAD_HISTORY_WINDOW_DAYS).atStartOfDay();
        List<CompletedSession> sessions = sessionRepository.findLoadInputsByUserIdSince(userId, windowStart);
        Map<LocalDate, Map<String, Double>> dailyTssMap = buildDailyTssMap(sessions);

        LocalDate startDate = determineEmaStartDate(sessions, from);

        // Warm up EMA before the requested window
        EmaState state = runEma(new EmaState(0, 0), startDate, from.minusDays(1), dailyTssMap);

        return collectPmcWindow(state, from, to, dailyTssMap);
    }

    private LocalDate determineEmaStartDate(List<CompletedSession> sessions, LocalDate from) {
        // Start EMA from the earliest session or from 'from' date, whichever is earlier
        LocalDate startDate = sessions.isEmpty() ? from : sessions.getFirst().getCompletedAt().toLocalDate();
        if (from.isBefore(startDate)) startDate = from;
        return startDate;
    }

    private List<PmcDataPoint> collectPmcWindow(EmaState initial, LocalDate from, LocalDate to,
                                                  Map<LocalDate, Map<String, Double>> dailyTssMap) {
        List<PmcDataPoint> result = new ArrayList<>();
        EmaState state = initial;
        LocalDate cursor = from;
        while (!cursor.isAfter(to)) {
            Map<String, Double> sports = dailyTssMap.getOrDefault(cursor, Map.of());
            double dailyTss = sports.values().stream().mapToDouble(Double::doubleValue).sum();
            state = state.step(dailyTss);
            result.add(new PmcDataPoint(cursor,
                    Math.round(state.ctl() * 10.0) / 10.0,
                    Math.round(state.atl() * 10.0) / 10.0,
                    Math.round((state.ctl() - state.atl()) * 10.0) / 10.0,
                    dailyTss, sports, false));
            cursor = cursor.plusDays(1);
        }
        return result;
    }

    private record EmaState(double ctl, double atl) {
        EmaState step(double dailyTss) {
            return new EmaState(ctl + (dailyTss - ctl) * K_CTL, atl + (dailyTss - atl) * K_ATL);
        }
    }

    private EmaState runEma(EmaState state, LocalDate from, LocalDate to,
                            Map<LocalDate, Map<String, Double>> dailyTssMap) {
        LocalDate cursor = from;
        while (!cursor.isAfter(to)) {
            double dailyTss = dailyTssMap.getOrDefault(cursor, Map.of())
                    .values().stream().mapToDouble(Double::doubleValue).sum();
            state = state.step(dailyTss);
            cursor = cursor.plusDays(1);
        }
        return state;
    }

    private Map<LocalDate, Map<String, Double>> buildDailyTssMap(List<CompletedSession> sessions) {
        // Swimming excluded from PMC: CSS-based TSS is not directly comparable to
        // cycling/running TSS and would distort CTL/ATL/TSB load tracking.
        return sessions.stream()
                .filter(s -> s.getTss() != null && s.getCompletedAt() != null)
                .filter(s -> !"SWIMMING".equals(Optional.ofNullable(s.getSportType()).orElse("CYCLING")))
                .collect(Collectors.groupingBy(
                        s -> s.getCompletedAt().toLocalDate(),
                        Collectors.toMap(
                                s -> Optional.ofNullable(s.getSportType()).orElse("CYCLING"),
                                CompletedSession::getTss,
                                Double::sum,
                                HashMap::new)));
    }
}
