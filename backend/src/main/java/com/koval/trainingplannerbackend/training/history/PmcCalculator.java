package com.koval.trainingplannerbackend.training.history;

import com.koval.trainingplannerbackend.training.history.AnalyticsService.PmcDataPoint;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;

/**
 * Banister impulse–response maths behind the PMC: CTL (42-day EMA of daily TSS), ATL (7-day EMA)
 * and TSB = CTL − ATL. Shared by actual history and the forecast from scheduled workouts.
 */
final class PmcCalculator {

    private static final int CTL_TIME_CONSTANT = 42;
    private static final int ATL_TIME_CONSTANT = 7;
    private static final double K_CTL = 1.0 - Math.exp(-1.0 / CTL_TIME_CONSTANT);
    private static final double K_ATL = 1.0 - Math.exp(-1.0 / ATL_TIME_CONSTANT);

    private PmcCalculator() {}

    /** Fitness (CTL) and fatigue (ATL) at the end of a day. */
    record Load(double ctl, double atl) {
        static final Load ZERO = new Load(0, 0);

        Load step(double dailyTss) {
            return new Load(ctl + (dailyTss - ctl) * K_CTL, atl + (dailyTss - atl) * K_ATL);
        }

        double tsb() {
            return ctl - atl;
        }
    }

    /** Daily TSS per sport of the sessions {@code sport} includes. */
    static Map<LocalDate, Map<String, Double>> dailyTss(List<CompletedSession> sessions, PmcSport sport) {
        return sessions.stream()
                .filter(s -> s.getTss() != null && s.getCompletedAt() != null)
                .filter(s -> sport.includes(s.getSportType()))
                .collect(Collectors.groupingBy(
                        s -> s.getCompletedAt().toLocalDate(),
                        Collectors.toMap(
                                s -> Optional.ofNullable(s.getSportType()).orElse("CYCLING"),
                                CompletedSession::getTss,
                                Double::sum,
                                HashMap::new)));
    }

    /** Advances {@code state} through every day of [from, to]. */
    static Load run(Load state, LocalDate from, LocalDate to, Map<LocalDate, Map<String, Double>> daily) {
        for (LocalDate d = from; !d.isAfter(to); d = d.plusDays(1)) {
            state = state.step(total(daily.getOrDefault(d, Map.of())));
        }
        return state;
    }

    /** One point per day of [from, to], starting from {@code state} (the load at the end of from − 1). */
    static List<PmcDataPoint> points(Load state, LocalDate from, LocalDate to,
                                     Map<LocalDate, Map<String, Double>> daily, boolean predicted) {
        List<PmcDataPoint> result = new ArrayList<>();
        for (LocalDate d = from; !d.isAfter(to); d = d.plusDays(1)) {
            Map<String, Double> sports = daily.getOrDefault(d, Map.of());
            double dailyTss = total(sports);
            state = state.step(dailyTss);
            result.add(new PmcDataPoint(d, round1(state.ctl()), round1(state.atl()), round1(state.tsb()),
                    dailyTss, sports, predicted));
        }
        return result;
    }

    static double round1(double value) {
        return Math.round(value * 10.0) / 10.0;
    }

    private static double total(Map<String, Double> sports) {
        return sports.values().stream().mapToDouble(Double::doubleValue).sum();
    }
}
