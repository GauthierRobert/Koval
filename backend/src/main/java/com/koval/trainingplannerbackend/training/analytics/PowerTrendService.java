package com.koval.trainingplannerbackend.training.analytics;

import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.auth.threshold.ThresholdHistoryService;
import com.koval.trainingplannerbackend.auth.threshold.ThresholdTimeline;
import com.koval.trainingplannerbackend.auth.threshold.ThresholdType;
import com.koval.trainingplannerbackend.training.analytics.dto.CriticalPowerHistoryResponse;
import com.koval.trainingplannerbackend.training.analytics.dto.CriticalPowerPoint;
import com.koval.trainingplannerbackend.training.analytics.dto.DurabilityLevel;
import com.koval.trainingplannerbackend.training.analytics.dto.DurabilityMonth;
import com.koval.trainingplannerbackend.training.analytics.dto.DurabilityResponse;
import com.koval.trainingplannerbackend.training.cycling.RideProfile;
import com.koval.trainingplannerbackend.training.cycling.RideProfileCalculator;
import com.koval.trainingplannerbackend.training.cycling.RideProfileService;
import com.koval.trainingplannerbackend.training.cycling.RideProfileService.AnalyticsInputs;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.metrics.SessionPowerCurveBackfill;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * How the rider's power changes over time: critical power and W′ month by month, and durability
 * (best efforts after 1000, 2000 and 3000 kJ of work against fresh ones).
 */
@Service
public class PowerTrendService {

    /** Each monthly CP point uses the best efforts of the 90 days up to the month's end. */
    static final int CP_WINDOW_DAYS = 90;
    private static final List<Integer> CP_REPORTED = List.of(300, 600, 1200);

    private final RideProfileService rideProfileService;
    private final SessionPowerCurveBackfill powerCurveBackfill;
    private final UserService userService;
    private final ThresholdHistoryService thresholdHistoryService;

    public PowerTrendService(RideProfileService rideProfileService, SessionPowerCurveBackfill powerCurveBackfill,
                             UserService userService, ThresholdHistoryService thresholdHistoryService) {
        this.rideProfileService = rideProfileService;
        this.powerCurveBackfill = powerCurveBackfill;
        this.userService = userService;
        this.thresholdHistoryService = thresholdHistoryService;
    }

    public CriticalPowerHistoryResponse criticalPowerHistory(String userId, LocalDate from, LocalDate to) {
        AnalyticsRange.validate(from, to);
        List<CompletedSession> rides = rideProfileService.load(userId, from.minusDays(CP_WINDOW_DAYS - 1), to)
                .sessions().stream().filter(RideProfileService::isCycling).toList();
        List<String> missing = rides.stream()
                .filter(s -> s.getPowerCurve() == null && RideProfileService.hasFit(s))
                .map(CompletedSession::getId)
                .toList();
        if (!missing.isEmpty()) powerCurveBackfill.computeMissing(missing);
        ThresholdTimeline timeline = thresholdHistoryService.timeline(userService.getUserById(userId));

        // Rides ordered by day, so each month only visits the rides of its own window (two
        // pointers moving forward) instead of every ride; a maximum does not depend on order.
        List<CompletedSession> byDay = rides.stream()
                .sorted(Comparator.comparing(s -> s.getCompletedAt().toLocalDate()))
                .toList();
        int lo = 0;
        int hi = 0;
        List<CriticalPowerPoint> points = new ArrayList<>();
        for (YearMonth m = YearMonth.from(from); !m.isAfter(YearMonth.from(to)); m = m.plusMonths(1)) {
            LocalDate end = m.atEndOfMonth().isAfter(to) ? to : m.atEndOfMonth();
            LocalDate start = end.minusDays(CP_WINDOW_DAYS - 1);
            while (lo < byDay.size() && byDay.get(lo).getCompletedAt().toLocalDate().isBefore(start)) lo++;
            if (hi < lo) hi = lo;
            while (hi < byDay.size() && !byDay.get(hi).getCompletedAt().toLocalDate().isAfter(end)) hi++;
            Map<Integer, Double> best = new HashMap<>();
            int count = 0;
            for (CompletedSession s : byDay.subList(lo, hi)) {
                if (s.getPowerCurve() == null) continue;
                count++;
                for (int d : CP_REPORTED) {
                    Double w = s.getPowerCurve().get(d);
                    if (w != null && w > 0) best.merge(d, w, Math::max);
                }
            }
            CriticalPowerModel.Fit fit = CriticalPowerModel.fit(best);
            points.add(new CriticalPowerPoint(m.toString(), start, end,
                    fit == null ? null : fit.cp(),
                    fit == null ? null : Math.round(fit.wPrimeJoules() / 100) / 10.0,
                    round(best.get(300)), round(best.get(600)), round(best.get(1200)),
                    timeline.valueAt(ThresholdType.FTP, end), count));
        }
        return new CriticalPowerHistoryResponse(from, to, CP_WINDOW_DAYS, points, missing.size());
    }

    public DurabilityResponse durability(String userId, LocalDate from, LocalDate to) {
        AnalyticsRange.validate(from, to);
        AnalyticsInputs inputs = rideProfileService.load(userId, from, to);
        List<RideProfile> all = new ArrayList<>();
        Map<YearMonth, List<RideProfile>> byMonth = new TreeMap<>();
        for (CompletedSession s : inputs.sessions()) {
            if (!RideProfileService.isCycling(s)) continue;
            RideProfile p = RideProfileService.usableProfile(s);
            if (p == null || p.durability() == null || p.durability().isEmpty()) continue;
            all.add(p);
            byMonth.computeIfAbsent(YearMonth.from(s.getCompletedAt()), k -> new ArrayList<>()).add(p);
        }
        List<DurabilityMonth> months = byMonth.entrySet().stream()
                .map(e -> new DurabilityMonth(e.getKey().toString(), levels(e.getValue())))
                .toList();
        return new DurabilityResponse(from, to, levels(all), months, inputs.pendingRides());
    }

    /** Best 5 and 20 min per work level across the rides, with the drop against the fresh level. */
    static List<DurabilityLevel> levels(List<RideProfile> rides) {
        List<DurabilityLevel> out = new ArrayList<>();
        Double fresh5 = null;
        Double fresh20 = null;
        for (int level : RideProfileCalculator.DURABILITY_LEVELS_KJ) {
            Double best5 = null;
            Double best20 = null;
            int count = 0;
            for (RideProfile p : rides) {
                RideProfile.DurabilityPoint point = p.durabilityAt(level);
                if (point == null) continue;
                count++;
                best5 = max(best5, point.best5min());
                best20 = max(best20, point.best20min());
            }
            if (count == 0) break;
            if (level == 0) {
                fresh5 = best5;
                fresh20 = best20;
                out.add(new DurabilityLevel(level, best5, best20, count, null, null));
            } else {
                out.add(new DurabilityLevel(level, best5, best20, count, drop(fresh5, best5), drop(fresh20, best20)));
            }
        }
        return out;
    }

    private static Double drop(Double fresh, Double later) {
        if (fresh == null || later == null || fresh <= 0) return null;
        return Math.round((fresh - later) / fresh * 1000) / 10.0;
    }

    private static Double max(Double a, Double b) {
        if (a == null) return b;
        if (b == null) return a;
        return Math.max(a, b);
    }

    private static Double round(Double v) {
        return v == null ? null : Math.round(v * 10) / 10.0;
    }
}
