package com.koval.trainingplannerbackend.training.history;

import com.koval.trainingplannerbackend.auth.threshold.ThresholdSnapshot;
import com.koval.trainingplannerbackend.training.metrics.TssCalculator;
import com.koval.trainingplannerbackend.training.model.SportType;

import java.util.Optional;

/**
 * Single source of truth for a completed session's training load (TSS + IF). Precedence:
 * <ol>
 *   <li>power (NP, else average power) / FTP — cycling and brick;</li>
 *   <li>pace (normalized, else average speed) against threshold pace (running, brick) or CSS
 *       (swimming, sTSS = h × IF³ × 100);</li>
 *   <li>heart rate: hrTSS from average HR / LTHR, else Banister TRIMP from max and resting HR;</li>
 *   <li>RPE (Coggan/Allen table).</li>
 * </ol>
 */
public final class SessionLoadCalculator {

    private SessionLoadCalculator() {}

    /** A computed load and how it was obtained. */
    public record LoadEstimate(double tss, double intensityFactor, TssSource source) {}

    /** The load of {@code session} against {@code thresholds}; empty when nothing can be derived. */
    public static Optional<LoadEstimate> estimate(CompletedSession session, ThresholdSnapshot thresholds) {
        int duration = loadDurationSeconds(session);
        if (duration <= 0 || thresholds == null) return Optional.empty();
        SportType sport = SportType.fromString(session.getSportType());
        return fromPowerOrPace(session, thresholds, sport, duration)
                .or(() -> fromHeartRate(session, thresholds, duration))
                .or(() -> fromRpe(session, duration));
    }

    /**
     * Duration to attribute physiological load to. Prefers moving time (excludes pauses) so
     * red-light/photo-stop minutes don't inflate TSS; falls back to elapsed time.
     */
    public static int loadDurationSeconds(CompletedSession session) {
        Integer moving = session.getMovingTimeSeconds();
        return moving != null && moving > 0 ? moving : session.getTotalDurationSeconds();
    }

    private static Optional<LoadEstimate> fromPowerOrPace(CompletedSession s, ThresholdSnapshot t,
                                                         SportType sport, int duration) {
        return switch (sport) {
            case CYCLING -> fromPower(s, t, duration);
            case RUNNING -> fromRunPace(s, t, duration);
            case SWIMMING -> fromSwimPace(s, t, duration);
            case BRICK -> fromPower(s, t, duration).or(() -> fromRunPace(s, t, duration));
        };
    }

    private static Optional<LoadEstimate> fromPower(CompletedSession s, ThresholdSnapshot t, int duration) {
        int ftp = orZero(t.ftp());
        double power = effectivePower(s);
        if (ftp <= 0 || power <= 0) return Optional.empty();
        double intensity = power / ftp;
        return Optional.of(new LoadEstimate(TssCalculator.computeTss(duration, intensity), intensity, TssSource.POWER));
    }

    private static Optional<LoadEstimate> fromRunPace(CompletedSession s, ThresholdSnapshot t, int duration) {
        int paceSec = orZero(t.thresholdPace());
        double speed = effectivePaceSpeed(s);
        if (paceSec <= 0 || speed <= 0) return Optional.empty();
        double intensity = speed / (1000.0 / paceSec);
        return Optional.of(new LoadEstimate(TssCalculator.computeTss(duration, intensity), intensity, TssSource.PACE));
    }

    private static Optional<LoadEstimate> fromSwimPace(CompletedSession s, ThresholdSnapshot t, int duration) {
        int cssSec = orZero(t.css());
        double speed = effectivePaceSpeed(s);
        if (cssSec <= 0 || speed <= 0) return Optional.empty();
        double intensity = speed / (100.0 / cssSec);
        return Optional.of(new LoadEstimate(TssCalculator.computeSwimTss(duration, intensity), intensity, TssSource.PACE));
    }

    private static Optional<LoadEstimate> fromHeartRate(CompletedSession s, ThresholdSnapshot t, int duration) {
        double avgHr = s.getAvgHR();
        if (avgHr <= 0) return Optional.empty();
        int lthr = orZero(t.lthr());
        if (lthr > 0) {
            double intensity = TssCalculator.intensityFactorFromHeartRate(avgHr, lthr);
            return Optional.of(new LoadEstimate(TssCalculator.computeTss(duration, intensity), intensity,
                    TssSource.HEART_RATE));
        }
        double tss = TssCalculator.tssFromTrimp(duration, avgHr, orZero(t.restingHr()), orZero(t.maxHr()));
        if (tss <= 0) return Optional.empty();
        return Optional.of(new LoadEstimate(tss, TssCalculator.computeIf(tss, duration), TssSource.TRIMP));
    }

    private static Optional<LoadEstimate> fromRpe(CompletedSession s, int duration) {
        Integer rpe = s.getRpe();
        if (rpe == null || rpe <= 0) return Optional.empty();
        double intensity = TssCalculator.intensityFactorFromRpe(rpe);
        return Optional.of(new LoadEstimate(TssCalculator.computeTss(duration, intensity), intensity, TssSource.RPE));
    }

    /** NP when available (Coggan IF = NP / FTP), else average power. */
    private static double effectivePower(CompletedSession session) {
        Double np = session.getNormalizedPower();
        return np != null && np > 0 ? np : session.getAvgPower();
    }

    /** Normalized speed (NGP/NSS from FIT samples) when available, else average speed. */
    private static double effectivePaceSpeed(CompletedSession session) {
        Double ns = session.getNormalizedSpeed();
        return ns != null && ns > 0 ? ns : session.getAvgSpeed();
    }

    private static int orZero(Integer val) {
        return val == null ? 0 : val;
    }
}
