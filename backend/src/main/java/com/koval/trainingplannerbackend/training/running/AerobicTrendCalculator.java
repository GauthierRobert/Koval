package com.koval.trainingplannerbackend.training.running;

import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.running.RunProfileService.ProfiledRun;
import com.koval.trainingplannerbackend.training.running.dto.AerobicRun;
import com.koval.trainingplannerbackend.training.running.dto.AerobicTrend;
import com.koval.trainingplannerbackend.training.running.dto.AerobicWeek;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;

/**
 * Picks the runs that can be compared for aerobic efficiency (steady, easy, not too hilly) and
 * follows their efficiency over time. Pure computation.
 */
public final class AerobicTrendCalculator {

    static final int MIN_STEADY_SECONDS = 20 * 60;
    /** Easy: average heart rate at most 85 % of the highest 30 s heart rate seen in runs. */
    static final double EASY_HR_FRACTION = 0.85;
    /** Steady: 1-minute speeds vary by at most 12 % (intervals and fartleks vary more). */
    static final double MAX_PACE_VARIABILITY = 0.12;
    /** Flat enough: efficiency uses raw speed (only the decoupling is grade-adjusted), so hilly runs would read as less efficient. */
    static final double MAX_CLIMB_PER_KM = 15;
    static final int MIN_TREND_RUNS = 4;
    static final int MIN_TREND_DAYS = 14;

    private AerobicTrendCalculator() {}

    /** Highest 30 s heart rate across the runs, null when none carried heart rate. */
    static Integer maxHeartRate(List<ProfiledRun> runs) {
        return runs.stream()
                .map(ProfiledRun::profile)
                .filter(Objects::nonNull)
                .map(RunProfile::maxHeartRate)
                .filter(Objects::nonNull)
                .max(Integer::compare)
                .orElse(null);
    }

    static Integer ceiling(Integer maxHeartRate) {
        return maxHeartRate == null ? null : (int) Math.round(maxHeartRate * EASY_HR_FRACTION);
    }

    static AerobicRun classify(ProfiledRun run, Integer hrCeiling) {
        CompletedSession s = run.session();
        RunProfile p = run.profile();
        LocalDate date = s.getCompletedAt().toLocalDate();
        if (p == null || p.paceCurve() == null || p.paceCurve().isEmpty()) {
            return new AerobicRun(s.getId(), s.getTitle(), date, null, s.getTotalDistance(), null,
                    null, null, null, false, "NO_DATA");
        }
        Integer hr = p.avgHeartRate() == null ? null : (int) Math.round(p.avgHeartRate());
        String exclusion = exclusion(p, hrCeiling);
        return new AerobicRun(s.getId(), s.getTitle(), date, p.steadySeconds(), s.getTotalDistance(), hr,
                p.avgSpeed(), p.efficiency(), p.decouplingPct(), exclusion == null, exclusion);
    }

    private static String exclusion(RunProfile p, Integer hrCeiling) {
        if (p.avgHeartRate() == null) return "NO_HEART_RATE";
        if (p.efficiency() == null || p.steadySeconds() == null || p.steadySeconds() < MIN_STEADY_SECONDS) {
            return "TOO_SHORT";
        }
        if (hrCeiling != null && p.avgHeartRate() > hrCeiling) return "TOO_HARD";
        if (p.paceVariability() != null && p.paceVariability() > MAX_PACE_VARIABILITY) return "UNSTEADY";
        if (p.climbPerKm() != null && p.climbPerKm() > MAX_CLIMB_PER_KM) return "HILLY";
        return null;
    }

    /** Weekly medians of the counted runs, weeks starting on Monday, oldest first. */
    static List<AerobicWeek> weeks(List<AerobicRun> runs) {
        Map<LocalDate, List<AerobicRun>> byWeek = new TreeMap<>();
        for (AerobicRun r : runs) {
            if (!r.included()) continue;
            LocalDate monday = r.date().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
            byWeek.computeIfAbsent(monday, k -> new ArrayList<>()).add(r);
        }
        List<AerobicWeek> out = new ArrayList<>();
        byWeek.forEach((week, list) -> out.add(new AerobicWeek(week,
                round(median(list.stream().map(AerobicRun::efficiency).toList()), 3),
                roundOrNull(median(list.stream().map(AerobicRun::decouplingPct).filter(Objects::nonNull).toList()), 1),
                list.size())));
        return out;
    }

    /** Least-squares line of efficiency against days; null below 4 runs or a 2-week span. */
    static AerobicTrend trend(List<AerobicRun> runs) {
        List<AerobicRun> counted = runs.stream().filter(AerobicRun::included).toList();
        if (counted.size() < MIN_TREND_RUNS) return null;
        LocalDate first = counted.getFirst().date();
        int span = (int) ChronoUnit.DAYS.between(first, counted.getLast().date());
        if (span < MIN_TREND_DAYS) return null;

        double mx = 0;
        double my = 0;
        for (AerobicRun r : counted) {
            mx += ChronoUnit.DAYS.between(first, r.date());
            my += r.efficiency();
        }
        mx /= counted.size();
        my /= counted.size();
        double sxy = 0;
        double sxx = 0;
        for (AerobicRun r : counted) {
            double dx = ChronoUnit.DAYS.between(first, r.date()) - mx;
            sxy += dx * (r.efficiency() - my);
            sxx += dx * dx;
        }
        double slope = sxx > 0 ? sxy / sxx : 0;
        double start = my - slope * mx;
        double end = start + slope * span;
        if (start <= 0) return null;
        return new AerobicTrend(round(start, 3), round(end, 3), round((end - start) / start * 100, 1),
                span, counted.size());
    }

    static Double typicalDecoupling(List<AerobicRun> runs) {
        return roundOrNull(median(runs.stream().filter(AerobicRun::included)
                .map(AerobicRun::decouplingPct).filter(Objects::nonNull).toList()), 1);
    }

    private static Double median(List<Double> values) {
        if (values.isEmpty()) return null;
        List<Double> sorted = values.stream().sorted().toList();
        int n = sorted.size();
        return n % 2 == 1 ? sorted.get(n / 2) : (sorted.get(n / 2 - 1) + sorted.get(n / 2)) / 2;
    }

    private static double round(Double v, int decimals) {
        double f = Math.pow(10, decimals);
        return Math.round(v * f) / f;
    }

    private static Double roundOrNull(Double v, int decimals) {
        return v == null ? null : round(v, decimals);
    }
}
