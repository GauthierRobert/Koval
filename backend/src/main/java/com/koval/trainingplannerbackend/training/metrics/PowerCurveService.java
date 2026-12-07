package com.koval.trainingplannerbackend.training.metrics;

import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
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
 * <p>Curves are computed server-side from the FIT file backing each session and persisted
 * to {@code CompletedSession.powerCurve}. Range queries read only projected fields and never
 * parse FIT files inline: missing curves are computed by {@link SessionPowerCurveBackfill}
 * in the background and the answer reports how many sessions are still pending. Only cycling
 * sessions are processed.
 */
@Service
public class PowerCurveService {

    /** Standard durations (seconds) reported in the curve. Capped at 2h. */
    public static final int[] CURVE_DURATIONS = {
            5, 15, 30, 60, 120, 300, 600, 1200, 1800, 3600, 5400, 7200
    };

    private final CompletedSessionRepository sessionRepository;
    private final SessionPowerCurveBackfill backfill;
    private final MongoTemplate mongoTemplate;

    public PowerCurveService(CompletedSessionRepository sessionRepository,
                             SessionPowerCurveBackfill backfill,
                             MongoTemplate mongoTemplate) {
        this.sessionRepository = sessionRepository;
        this.backfill = backfill;
        this.mongoTemplate = mongoTemplate;
    }

    /**
     * A range curve together with the number of sessions whose curve is still being computed
     * in the background ({@code pendingSessions > 0} means the curve may still rise).
     */
    public record PowerCurveResult(Map<Integer, Double> curve, int pendingSessions) {
        public boolean partial() {
            return pendingSessions > 0;
        }
    }

    /** Power records for a range, with the number of sessions still being computed. */
    public record PowerRecordsResult(List<PowerRecord> records, int pendingSessions) {
        public boolean partial() {
            return pendingSessions > 0;
        }
    }

    /**
     * Best power curve across cycling sessions in a date range. Sessions whose curve is not
     * computed yet are left out and queued for background computation.
     */
    public Map<Integer, Double> getBestPowerCurve(String userId, LocalDate from, LocalDate to) {
        return getBestPowerCurveWithStatus(userId, from, to).curve();
    }

    /** {@link #getBestPowerCurve} plus how many sessions are still pending. */
    public PowerCurveResult getBestPowerCurveWithStatus(String userId, LocalDate from, LocalDate to) {
        CurveScan scan = scan(userId, from, to);
        return new PowerCurveResult(bestCurve(scan), scan.pending());
    }

    /** Best curves of two adjacent ranges, {@code [from, split]} and {@code [split + 1 day, to]}. */
    public record SplitPowerCurves(Map<Integer, Double> first, Map<Integer, Double> second) {}

    /**
     * Same result as {@link #getBestPowerCurve} for {@code [from, split]} and for
     * {@code [split + 1 day, to]} (each half's missing curves queued in its own
     * {@link SessionPowerCurveBackfill#computeMissing} call, as two calls would), with one query.
     */
    public SplitPowerCurves getBestPowerCurves(String userId, LocalDate from, LocalDate split, LocalDate to) {
        LocalDateTime boundary = split.plusDays(1).atStartOfDay();
        List<CompletedSession> sessions = sessionRepository.findPowerCurveInputs(
                userId, from.atStartOfDay(), to.plusDays(1).atStartOfDay());
        List<CompletedSession> first = new ArrayList<>();
        List<CompletedSession> second = new ArrayList<>();
        for (CompletedSession s : sessions) {
            if (s.getCompletedAt().isBefore(boundary)) first.add(s);
            else second.add(s);
        }
        return new SplitPowerCurves(bestCurve(scan(first)), bestCurve(scan(second)));
    }

    private Map<Integer, Double> bestCurve(CurveScan scan) {
        Map<Integer, Double> bestCurve = initializeEmptyCurve();
        scan.curves().values().forEach(c -> mergeBestValues(bestCurve, c));
        bestCurve.entrySet().removeIf(e -> e.getValue() <= 0);
        return bestCurve;
    }

    /**
     * Power curve for a single completed session. Computed from the FIT file on first access
     * (a single file, so done inline) and persisted on the session document for subsequent
     * calls. Returns an empty map for non-cycling sessions or when no power data is available.
     *
     * @param sessionId the completed session identifier
     * @param userId    the owning user identifier
     */
    // The ownership check runs inside the method, so the caller is part of the cache key:
    // keyed on the session alone, another user would be served the owner's cached curve.
    @Cacheable(value = "sessionPowerCurves", key = "#sessionId + '_' + #userId")
    public Map<Integer, Double> getSessionPowerCurve(String sessionId, String userId) {
        Query owned = Query.query(Criteria.where("_id").is(sessionId).and("userId").is(userId));
        owned.fields().include("sportType", "powerCurve", "fitFileId", "fitGcsObject");
        CompletedSession session = mongoTemplate.findOne(owned, CompletedSession.class);
        return session == null ? Map.of() : ensureSessionCurve(session);
    }

    /**
     * Force-recompute the curve for a session and clear its cache entries. Call this when
     * the FIT file attached to a session changes (upload/replace). Entries are keyed per
     * caller, so the whole cache is cleared (FIT changes are rare).
     */
    @CacheEvict(value = "sessionPowerCurves", allEntries = true)
    public void invalidateSessionPowerCurve(String sessionId) {
        // Partial update: clears the two FIT-derived fields without rewriting the document.
        var result = mongoTemplate.updateFirst(
                Query.query(Criteria.where("_id").is(sessionId)),
                new Update().unset("powerCurve").unset("rideProfile"),
                CompletedSession.class);
        if (result.getMatchedCount() > 0) {
            backfill.computeMissing(List.of(sessionId));
        }
    }

    /** All-time personal records (best average power by duration) for a user. */
    public Map<Integer, Double> getPersonalRecords(String userId) {
        LocalDate today = LocalDate.now();
        return getBestPowerCurve(userId, earliestSessionDate(userId).orElse(today), today);
    }

    /** Day of the user's oldest completed session, the start of an "all-time" range. */
    public Optional<LocalDate> earliestSessionDate(String userId) {
        return sessionRepository.findCompletedAtAscending(userId, PageRequest.of(0, 1)).stream()
                .map(CompletedSession::getCompletedAt)
                .filter(Objects::nonNull)
                .map(LocalDateTime::toLocalDate)
                .findFirst();
    }

    /**
     * Best effort per duration in a date range, each with the session it was set in.
     * Durations without any power data are left out; the list is ordered by duration.
     */
    public List<PowerRecord> getPowerRecords(String userId, LocalDate from, LocalDate to) {
        return getPowerRecordsWithStatus(userId, from, to).records();
    }

    /**
     * {@link #getPowerRecords} plus how many sessions are still pending. A {@code null}
     * {@code from} means all time (from the user's earliest session).
     */
    public PowerRecordsResult getPowerRecordsWithStatus(String userId, LocalDate from, LocalDate to) {
        LocalDate start = from != null ? from : earliestSessionDate(userId).orElse(to);
        CurveScan scan = scan(userId, start, to);
        List<PowerRecord> records = bestEfforts(scan.sessions(), s -> scan.curves().get(s.getId()));
        return new PowerRecordsResult(records, scan.pending());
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

    /** Cycling sessions of a range with the curves available now; the missing ones are queued. */
    private record CurveScan(List<CompletedSession> sessions,
                             Map<String, Map<Integer, Double>> curves,
                             int pending) {
    }

    private CurveScan scan(String userId, LocalDate from, LocalDate to) {
        return scan(sessionRepository.findPowerCurveInputs(
                userId, from.atStartOfDay(), to.plusDays(1).atStartOfDay()));
    }

    private CurveScan scan(List<CompletedSession> sessions) {
        Map<String, Map<Integer, Double>> curves = new HashMap<>();
        List<String> missing = new ArrayList<>();
        for (CompletedSession s : sessions) {
            if (s.getPowerCurve() != null) {
                curves.put(s.getId(), s.getPowerCurve());
            } else if (SessionPowerCurveBackfill.hasFit(s)) {
                missing.add(s.getId());
            }
        }
        if (!missing.isEmpty()) backfill.computeMissing(missing);
        return new CurveScan(sessions, curves, missing.size());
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
        List<CompletedSession> sessions = sessionRepository.findVolumeInputs(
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
        // so it is not downloaded and re-parsed on every request.
        Map<Integer, Double> existing = session.getPowerCurve();
        if (existing != null) return existing;
        if (!SessionPowerCurveBackfill.hasFit(session)) return Map.of();

        // FIT unreadable right now, or already being computed in the background: retry later.
        return backfill.compute(session.getId()).orElse(Map.of());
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

    public static boolean isCycling(CompletedSession session) {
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
                .filter(Objects::nonNull)
                .mapToDouble(Double::doubleValue)
                .sum();
    }

    private int getIsoWeek(LocalDate date) {
        return date.get(java.time.temporal.IsoFields.WEEK_OF_WEEK_BASED_YEAR);
    }
}
