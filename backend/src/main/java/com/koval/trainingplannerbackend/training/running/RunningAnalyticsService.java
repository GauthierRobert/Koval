package com.koval.trainingplannerbackend.training.running;

import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.club.test.ReferenceTarget;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.training.running.RunProfileService.ProfiledRun;
import com.koval.trainingplannerbackend.training.running.dto.AerobicRun;
import com.koval.trainingplannerbackend.training.running.dto.AerobicTrendResponse;
import com.koval.trainingplannerbackend.training.running.dto.CriticalSpeed;
import com.koval.trainingplannerbackend.training.running.dto.PaceProfileResponse;
import com.koval.trainingplannerbackend.training.running.dto.PaceRecord;
import com.koval.trainingplannerbackend.training.running.dto.ThresholdPaceResponse;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.List;

/**
 * Running analytics across many runs: the pace profile (best efforts, critical speed, race
 * predictions) and the aerobic efficiency trend of easy runs.
 */
@Service
public class RunningAnalyticsService {

    static final LocalDate ALL_TIME_FROM = LocalDate.of(2020, 1, 1);
    /** Extra history read for the maximum heart rate, so short periods still get a fair ceiling. */
    static final int MAX_HR_LOOKBACK_DAYS = 120;
    /** Suggest the critical-speed pace only when it beats the saved threshold by this much. */
    private static final double SUGGEST_IMPROVEMENT = 0.02;

    private final RunProfileService runProfileService;
    private final UserService userService;

    public RunningAnalyticsService(RunProfileService runProfileService, UserService userService) {
        this.runProfileService = runProfileService;
        this.userService = userService;
    }

    public PaceProfileResponse paceProfile(String userId, LocalDate from, LocalDate to) {
        validateRange(from, to);
        List<ProfiledRun> all = runProfileService.runs(userId, ALL_TIME_FROM.isBefore(from) ? ALL_TIME_FROM : from,
                LocalDate.now().isAfter(to) ? LocalDate.now() : to);
        List<ProfiledRun> period = all.stream().filter(r -> inRange(r, from, to)).toList();
        List<PaceRecord> periodBests = PaceModels.bestEfforts(period);
        CriticalSpeed cs = PaceModels.criticalSpeed(periodBests);
        Integer current = userService.getUserById(userId).getFunctionalThresholdPace();
        Integer suggested = cs != null && (current == null || current <= 0
                || cs.paceSecondsPerKm() <= current * (1 - SUGGEST_IMPROVEMENT))
                ? cs.paceSecondsPerKm() : null;
        return new PaceProfileResponse(from, to, period.size(), periodBests, PaceModels.bestEfforts(all), cs,
                PaceModels.predictions(periodBests), current, suggested);
    }

    public AerobicTrendResponse aerobicTrend(String userId, LocalDate from, LocalDate to) {
        validateRange(from, to);
        List<ProfiledRun> withHistory = runProfileService.runs(userId, from.minusDays(MAX_HR_LOOKBACK_DAYS), to);
        Integer maxHr = AerobicTrendCalculator.maxHeartRate(withHistory);
        Integer ceiling = AerobicTrendCalculator.ceiling(maxHr);
        List<AerobicRun> runs = withHistory.stream()
                .filter(r -> inRange(r, from, to))
                .map(r -> AerobicTrendCalculator.classify(r, ceiling))
                .toList();
        return new AerobicTrendResponse(from, to, maxHr, ceiling, runs, AerobicTrendCalculator.weeks(runs),
                AerobicTrendCalculator.trend(runs), AerobicTrendCalculator.typicalDecoupling(runs));
    }

    /** Saves the critical-speed pace of the period as the user's threshold pace. */
    public ThresholdPaceResponse applyThresholdPace(String userId, LocalDate from, LocalDate to) {
        validateRange(from, to);
        List<ProfiledRun> period = runProfileService.runs(userId, from, to);
        CriticalSpeed cs = PaceModels.criticalSpeed(PaceModels.bestEfforts(period));
        if (cs == null) {
            throw new ValidationException(
                    "Not enough hard 3 to 20 minute efforts in this period to estimate critical speed",
                    "CRITICAL_SPEED_UNAVAILABLE");
        }
        Integer previous = userService.applyTestReferenceUpdate(userId, ReferenceTarget.FUNCTIONAL_THRESHOLD_PACE,
                null, cs.paceSecondsPerKm());
        return new ThresholdPaceResponse(cs.paceSecondsPerKm(), previous);
    }

    private static boolean inRange(ProfiledRun run, LocalDate from, LocalDate to) {
        LocalDate day = run.session().getCompletedAt().toLocalDate();
        return !day.isBefore(from) && !day.isAfter(to);
    }

    private static void validateRange(LocalDate from, LocalDate to) {
        if (from == null || to == null || from.isAfter(to)) {
            throw new ValidationException("'from' must be on or before 'to'", "INVALID_DATE_RANGE");
        }
    }
}
