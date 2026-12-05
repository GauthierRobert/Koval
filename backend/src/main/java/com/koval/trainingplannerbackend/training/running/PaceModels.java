package com.koval.trainingplannerbackend.training.running;

import com.koval.trainingplannerbackend.training.running.RunProfileService.ProfiledRun;
import com.koval.trainingplannerbackend.training.running.dto.CriticalSpeed;
import com.koval.trainingplannerbackend.training.running.dto.PaceRecord;
import com.koval.trainingplannerbackend.training.running.dto.RacePrediction;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/** Best efforts, critical speed and race predictions from run pace curves. Pure computation. */
public final class PaceModels {

    /** Efforts the critical speed line is fitted on: the usual 3–20 minute window. */
    static final int[] CS_DURATIONS = {180, 300, 600, 720, 1200};
    /** Longest / shortest effort of the fit: below this the line is too sensitive to one point. */
    private static final double CS_MIN_SPAN = 2.5;
    /** D′ above this means the efforts were not all maximal (typical runners: 100–350 m). */
    private static final double MAX_D_PRIME = 600;
    private static final double RIEGEL_EXPONENT = 1.06;
    private static final int MIN_PREDICTION_BASIS_SECONDS = 300;
    private static final double MAX_EXTRAPOLATION = 12;

    private record Race(String id, double meters) {}

    private static final List<Race> RACES = List.of(
            new Race("FIVE_K", 5000), new Race("TEN_K", 10000),
            new Race("HALF_MARATHON", 21097.5), new Race("MARATHON", 42195));

    private PaceModels() {}

    /** For each curve duration, the run with the highest speed (the earliest one on a tie). */
    static List<PaceRecord> bestEfforts(List<ProfiledRun> runs) {
        Map<Integer, PaceRecord> best = new HashMap<>();
        for (ProfiledRun run : runs) {
            if (run.profile() == null || run.profile().paceCurve() == null) continue;
            for (int dur : RunProfileCalculator.CURVE_DURATIONS) {
                Double speed = run.profile().paceCurve().get(dur);
                if (speed == null || speed <= 0) continue;
                PaceRecord current = best.get(dur);
                if (current == null || speed > current.speedMps()) {
                    best.put(dur, PaceRecord.of(dur, speed, run.session()));
                }
            }
        }
        return Arrays.stream(RunProfileCalculator.CURVE_DURATIONS).mapToObj(best::get)
                .filter(Objects::nonNull).toList();
    }

    /**
     * Least-squares line through (t, distance) of the 3–20 min efforts: the slope is the critical
     * speed, the intercept D′. Null with fewer than two efforts, too narrow a window, or a line
     * that cannot come from maximal efforts (D′ not between 0 and 600 m).
     */
    static CriticalSpeed criticalSpeed(List<PaceRecord> records) {
        Map<Integer, PaceRecord> byDuration = new HashMap<>();
        records.forEach(r -> byDuration.put(r.durationSeconds(), r));
        List<PaceRecord> pts = Arrays.stream(CS_DURATIONS).mapToObj(byDuration::get)
                .filter(Objects::nonNull).toList();
        if (pts.size() < 2) return null;
        double tMin = pts.getFirst().durationSeconds();
        double tMax = pts.getLast().durationSeconds();
        if (tMax / tMin < CS_MIN_SPAN) return null;

        double mt = pts.stream().mapToDouble(PaceRecord::durationSeconds).average().orElse(0);
        double md = pts.stream().mapToDouble(PaceModels::distance).average().orElse(0);
        double sxy = 0;
        double sxx = 0;
        double syy = 0;
        for (PaceRecord p : pts) {
            double dx = p.durationSeconds() - mt;
            double dy = distance(p) - md;
            sxy += dx * dy;
            sxx += dx * dx;
            syy += dy * dy;
        }
        double cs = sxy / sxx;
        double dPrime = md - cs * mt;
        if (cs <= 0 || dPrime <= 0 || dPrime > MAX_D_PRIME) return null;
        double r2 = syy > 0 ? (sxy * sxy) / (sxx * syy) : 1;
        return new CriticalSpeed(Math.round(cs * 1000) / 1000.0, PaceRecord.paceOf(cs),
                (int) Math.round(dPrime),
                pts.stream().map(PaceRecord::durationSeconds).toList(),
                Math.round(r2 * 1000) / 1000.0);
    }

    /**
     * Race times by Riegel's formula, each from the effort (5 min or longer) closest to the race
     * in distance. Races more than 12× longer or shorter than every effort are left out.
     */
    static List<RacePrediction> predictions(List<PaceRecord> records) {
        List<PaceRecord> bases = records.stream()
                .filter(r -> r.durationSeconds() >= MIN_PREDICTION_BASIS_SECONDS).toList();
        if (bases.isEmpty()) return List.of();
        List<RacePrediction> out = new ArrayList<>();
        for (Race race : RACES) {
            PaceRecord basis = bases.stream()
                    .min(Comparator.comparingDouble(r -> Math.abs(Math.log(race.meters() / distance(r)))))
                    .orElseThrow();
            double ratio = race.meters() / distance(basis);
            double spread = Math.max(ratio, 1 / ratio);
            if (spread > MAX_EXTRAPOLATION) continue;
            double time = basis.durationSeconds() * Math.pow(ratio, RIEGEL_EXPONENT);
            out.add(new RacePrediction(race.id(), race.meters(), (int) Math.round(time),
                    (int) Math.round(time / (race.meters() / 1000)),
                    basis.durationSeconds(), basis.distanceMeters(), basis.date(),
                    spread <= 2 ? "HIGH" : spread <= 4 ? "MEDIUM" : "LOW"));
        }
        return out;
    }

    private static double distance(PaceRecord r) {
        return r.speedMps() * r.durationSeconds();
    }
}
