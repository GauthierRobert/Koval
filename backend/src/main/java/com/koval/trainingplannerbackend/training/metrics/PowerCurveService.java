package com.koval.trainingplannerbackend.training.metrics;

import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import com.koval.trainingplannerbackend.training.history.fit.FitFileStore;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Power curve analysis and volume aggregation across completed sessions.
 *
 * <p>Curves are computed server-side from the FIT file backing each session (read via
 * {@link FitFileStore}, which routes between GridFS and GCS). The first request for a
 * given session parses the FIT, runs the mean-max algorithm, and persists the result
 * to {@link CompletedSession#powerCurve}. Subsequent requests are served from the cache or
 * the persisted field. Only cycling sessions are processed.
 */
@Service
public class PowerCurveService {

    private static final Logger log = LoggerFactory.getLogger(PowerCurveService.class);

    /** Standard durations (seconds) reported in the curve. Capped at 2h. */
    public static final int[] CURVE_DURATIONS = {
            5, 15, 30, 60, 120, 300, 600, 1200, 1800, 3600, 5400, 7200
    };

    private final CompletedSessionRepository sessionRepository;
    private final FitFileStore fitFileStore;

    public PowerCurveService(CompletedSessionRepository sessionRepository,
                             FitFileStore fitFileStore) {
        this.sessionRepository = sessionRepository;
        this.fitFileStore = fitFileStore;
    }

    /**
     * Best power curve across cycling sessions in a date range. Lazily fills in any
     * sessions whose curve has not yet been computed.
     */
    public Map<Integer, Double> getBestPowerCurve(String userId, LocalDate from, LocalDate to) {
        List<CompletedSession> sessions = sessionRepository.findByUserIdAndCompletedAtBetween(
                userId, from.atStartOfDay(), to.plusDays(1).atStartOfDay());

        Map<Integer, Double> bestCurve = initializeEmptyCurve();

        sessions.stream()
                .filter(PowerCurveService::isCycling)
                .map(this::ensureSessionCurve)
                .filter(c -> c != null && !c.isEmpty())
                .forEach(c -> mergeBestValues(bestCurve, c));

        bestCurve.entrySet().removeIf(e -> e.getValue() <= 0);
        return bestCurve;
    }

    /**
     * Power curve for a single completed session. Computed lazily from the FIT file
     * on first access and persisted on the session document for subsequent calls.
     * Returns an empty map for non-cycling sessions or when no power data is available.
     *
     * @param sessionId the completed session identifier
     * @param userId    the owning user identifier
     */
    @Cacheable(value = "sessionPowerCurves", key = "#sessionId")
    public Map<Integer, Double> getSessionPowerCurve(String sessionId, String userId) {
        return sessionRepository.findByIdAndUserId(sessionId, userId)
                .map(this::ensureSessionCurve)
                .orElse(Map.of());
    }

    /**
     * Force-recompute the curve for a session and clear its cache entry. Call this when
     * the FIT file attached to a session changes (upload/replace).
     */
    @CacheEvict(value = "sessionPowerCurves", key = "#sessionId")
    public void invalidateSessionPowerCurve(String sessionId) {
        sessionRepository.findById(sessionId).ifPresent(s -> {
            s.setPowerCurve(null);
            sessionRepository.save(s);
        });
    }

    /** All-time personal records (best average power by duration) for a user. */
    public Map<Integer, Double> getPersonalRecords(String userId) {
        return getBestPowerCurve(userId, LocalDate.of(2020, 1, 1), LocalDate.now());
    }

    /**
     * Best effort per duration in a date range, each with the session it was set in.
     * Durations without any power data are left out; the list is ordered by duration.
     */
    public List<PowerRecord> getPowerRecords(String userId, LocalDate from, LocalDate to) {
        List<CompletedSession> sessions = sessionRepository.findByUserIdAndCompletedAtBetween(
                userId, from.atStartOfDay(), to.plusDays(1).atStartOfDay());
        return bestEfforts(sessions.stream().filter(PowerCurveService::isCycling).toList(),
                this::ensureSessionCurve);
    }

    /** Keeps, for each curve duration, the session with the highest power (the first one listed on a tie). */
    static List<PowerRecord> bestEfforts(List<CompletedSession> sessions,
                                         Function<CompletedSession, Map<Integer, Double>> curveOf) {
        Map<Integer, PowerRecord> best = new HashMap<>();
        for (CompletedSession session : sessions) {
            Map<Integer, Double> curve = curveOf.apply(session);
            if (curve == null) continue;
            for (int dur : CURVE_DURATIONS) {
                Double watts = curve.get(dur);
                if (watts == null || watts <= 0) continue;
                PowerRecord current = best.get(dur);
                if (current == null || watts > current.watts()) {
                    best.put(dur, PowerRecord.of(dur, watts, session));
                }
            }
        }
        return Arrays.stream(CURVE_DURATIONS).mapToObj(best::get).filter(Objects::nonNull).toList();
    }

    // ── Fatigue Resistance Index ─────────────────────────────────────

    /** Fatigue Resistance Index: ratio of 60-min to 5-min best power. */
    public record FriResult(double fri, double power5min, double power60min, String level) {}

    /**
     * Compute the Fatigue Resistance Index from a power curve map.
     * Returns {@code null} when the data is insufficient or misleading:
     * <ul>
     *   <li>Missing or zero 300s (5-min) or 3600s (60-min) entry.</li>
     *   <li>Flat curve (5-min power less than 20 % above 60-min power) — indicates
     *       no genuine maximal efforts, e.g. only Zone-2 rides.</li>
     * </ul>
     */
    public static FriResult computeFri(Map<Integer, Double> curve) {
        Double p5 = curve.get(300);
        Double p60 = curve.get(3600);
        if (p5 == null || p60 == null || p5 <= 0 || p60 <= 0) return null;
        // Variability guard: reject flat curves (Z2-only riding)
        if (p5 / p60 < 1.2) return null;
        double fri = Math.round((p60 / p5) * 1000.0) / 1000.0;
        String level;
        if (fri >= 0.80) level = "excellent";
        else if (fri >= 0.75) level = "good";
        else if (fri >= 0.70) level = "moderate";
        else level = "developing";
        return new FriResult(fri, p5, p60, level);
    }

    // ── Volume aggregation ──────────────────────────────────────────

    /**
     * Aggregated training volume for a single time period (week or month).
     */
    public record VolumeEntry(String period, double totalTss, long totalDurationSeconds,
                              double totalDistanceMeters, Map<String, Double> sportTss,
                              Map<String, Long> sportDurationSeconds,
                              Map<String, Double> sportDistanceMeters) {
    }

    /** Aggregate training volume by week or month. */
    public List<VolumeEntry> computeVolume(String userId, LocalDate from, LocalDate to, String groupBy) {
        List<CompletedSession> sessions = sessionRepository.findByUserIdAndCompletedAtBetween(
                userId, from.atStartOfDay(), to.plusDays(1).atStartOfDay());

        Map<String, List<CompletedSession>> grouped = groupSessionsByPeriod(sessions, groupBy);

        return grouped.entrySet().stream()
                .map(e -> aggregateVolumeEntry(e.getKey(), e.getValue()))
                .toList();
    }

    // ── Power curve computation ─────────────────────────────────────

    /**
     * Return the persisted power curve for a session, computing and saving it from the
     * FIT file on first access. Returns an empty map for non-cycling sessions, sessions
     * without a FIT file, or sessions whose FIT contains no power data.
     */
    private Map<Integer, Double> ensureSessionCurve(CompletedSession session) {
        if (!isCycling(session)) return Map.of();

        // Non-null means "already computed" — an empty map marks a FIT that holds no power data,
        // so it is not downloaded and re-parsed on every power-curve / personal-records request.
        Map<Integer, Double> existing = session.getPowerCurve();
        if (existing != null) return existing;

        if (session.getFitFileId() == null && session.getFitGcsObject() == null) return Map.of();

        Map<Integer, Double> curve = computePowerCurveFromFit(session);
        if (curve == null) return Map.of(); // FIT unreadable right now — retry on a later request

        session.setPowerCurve(curve);
        sessionRepository.save(session);
        return curve;
    }

    private Map<Integer, Double> computePowerCurveFromFit(CompletedSession session) {
        try {
            Optional<byte[]> bytes = fitFileStore.read(session);
            if (bytes.isEmpty()) return null;
            List<Integer> samples = FitPowerExtractor.extractPower(bytes.get());
            return computeMeanMaxCurve(samples);
        } catch (Exception e) {
            log.warn("Failed to compute power curve for session {}: {}", session.getId(), e.getMessage());
            return null;
        }
    }

    /**
     * Mean-maximal power curve via prefix sums. For each duration {@code w} in
     * {@link #CURVE_DURATIONS}, returns the highest moving average over any window of
     * {@code w} consecutive samples (assumed 1 Hz).
     */
    static Map<Integer, Double> computeMeanMaxCurve(List<Integer> samples) {
        int n = samples.size();
        if (n == 0) return Map.of();
        long[] cum = new long[n + 1];
        for (int i = 0; i < n; i++) cum[i + 1] = cum[i] + samples.get(i);

        Map<Integer, Double> curve = new LinkedHashMap<>();
        for (int dur : CURVE_DURATIONS) {
            if (dur > n) continue;
            long best = 0;
            for (int i = 0; i + dur <= n; i++) {
                long sum = cum[i + dur] - cum[i];
                if (sum > best) best = sum;
            }
            if (best > 0) curve.put(dur, Math.round((double) best / dur * 10.0) / 10.0);
        }
        return curve;
    }

    // ── Private helpers ─────────────────────────────────────────────

    private static boolean isCycling(CompletedSession session) {
        // Treat null as cycling for backwards compatibility with legacy sessions where
        // sportType was not yet stored — every other sport is excluded explicitly.
        String sport = session.getSportType();
        return sport == null || "CYCLING".equalsIgnoreCase(sport);
    }

    private Map<Integer, Double> initializeEmptyCurve() {
        Map<Integer, Double> curve = new LinkedHashMap<>();
        for (int dur : CURVE_DURATIONS) {
            curve.put(dur, 0.0);
        }
        return curve;
    }

    private void mergeBestValues(Map<Integer, Double> bestCurve, Map<Integer, Double> sessionCurve) {
        for (int dur : CURVE_DURATIONS) {
            Double val = sessionCurve.get(dur);
            if (val != null && val > bestCurve.getOrDefault(dur, 0.0)) {
                bestCurve.put(dur, val);
            }
        }
    }

    private Map<String, List<CompletedSession>> groupSessionsByPeriod(List<CompletedSession> sessions, String groupBy) {
        return sessions.stream()
                .filter(s -> s.getCompletedAt() != null)
                .collect(Collectors.groupingBy(
                        s -> periodKey(s.getCompletedAt().toLocalDate(), groupBy),
                        LinkedHashMap::new,
                        Collectors.toList()));
    }

    private String periodKey(LocalDate date, String groupBy) {
        return "month".equals(groupBy)
                ? date.getYear() + "-" + String.format("%02d", date.getMonthValue())
                : date.getYear() + "-W" + String.format("%02d", getIsoWeek(date));
    }

    private VolumeEntry aggregateVolumeEntry(String period, List<CompletedSession> sessions) {
        double totalTss = 0;
        long totalDuration = 0;
        double totalDistance = 0;
        Map<String, Double> sportTss = new HashMap<>();
        Map<String, Long> sportDuration = new HashMap<>();
        Map<String, Double> sportDistance = new HashMap<>();

        for (CompletedSession s : sessions) {
            double tss = Optional.ofNullable(s.getTss()).orElse(0.0);
            totalTss += tss;
            long duration = sessionDuration(s);
            totalDuration += duration;
            double dist = sessionDistance(s);
            totalDistance += dist;
            String sport = Optional.ofNullable(s.getSportType()).orElse("CYCLING");
            sportTss.merge(sport, tss, Double::sum);
            sportDuration.merge(sport, duration, Long::sum);
            sportDistance.merge(sport, dist, Double::sum);
        }

        return new VolumeEntry(period, Math.round(totalTss * 10.0) / 10.0,
                totalDuration, totalDistance, sportTss, sportDuration, sportDistance);
    }

    /** Moving duration in seconds, falling back to elapsed total when moving time is unknown. */
    private long sessionDuration(CompletedSession s) {
        Integer moving = s.getMovingTimeSeconds();
        return moving != null && moving > 0 ? moving : s.getTotalDurationSeconds();
    }

    private double sessionDistance(CompletedSession s) {
        if (s.getTotalDistance() != null && s.getTotalDistance() > 0) return s.getTotalDistance();
        if (s.getBlockSummaries() == null) return 0;
        return s.getBlockSummaries().stream()
                .map(CompletedSession.BlockSummary::distanceMeters)
                .filter(java.util.Objects::nonNull)
                .mapToDouble(Double::doubleValue)
                .sum();
    }

    private int getIsoWeek(LocalDate date) {
        return date.get(java.time.temporal.IsoFields.WEEK_OF_WEEK_BASED_YEAR);
    }
}
