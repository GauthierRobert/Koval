package com.koval.trainingplannerbackend.training.analytics;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.auth.threshold.ThresholdHistoryService;
import com.koval.trainingplannerbackend.auth.threshold.ThresholdTimeline;
import com.koval.trainingplannerbackend.auth.threshold.ThresholdType;
import com.koval.trainingplannerbackend.training.analytics.IntensityDistributionCalculator.Split;
import com.koval.trainingplannerbackend.training.analytics.dto.IntensityDistributionResponse;
import com.koval.trainingplannerbackend.training.analytics.dto.IntensityZones;
import com.koval.trainingplannerbackend.training.cycling.RideProfile;
import com.koval.trainingplannerbackend.training.cycling.RideProfileService;
import com.koval.trainingplannerbackend.training.cycling.RideProfileService.AnalyticsInputs;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.running.RunProfile;
import com.koval.trainingplannerbackend.training.running.RunProfileBackfill;
import com.koval.trainingplannerbackend.training.running.RunProfileService;
import org.springframework.stereotype.Service;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * Weekly training intensity distribution in three zones, from the power or heart-rate histograms
 * stored in the ride and run profiles, each session measured against the threshold (FTP or LTHR)
 * the athlete had on that day.
 */
@Service
public class IntensityDistributionService {

    private final RideProfileService rideProfileService;
    private final RunProfileService runProfileService;
    private final RunProfileBackfill runProfileBackfill;
    private final UserService userService;
    private final ThresholdHistoryService thresholdHistoryService;

    public IntensityDistributionService(RideProfileService rideProfileService, RunProfileService runProfileService,
                                        RunProfileBackfill runProfileBackfill, UserService userService,
                                        ThresholdHistoryService thresholdHistoryService) {
        this.rideProfileService = rideProfileService;
        this.runProfileService = runProfileService;
        this.runProfileBackfill = runProfileBackfill;
        this.userService = userService;
        this.thresholdHistoryService = thresholdHistoryService;
    }

    public IntensityDistributionResponse distribution(String userId, LocalDate from, LocalDate to,
                                                      IntensityBasis basis) {
        AnalyticsRange.validate(from, to);
        IntensityBasis b = basis == null ? IntensityBasis.POWER : basis;
        User user = userService.getUserById(userId);
        ThresholdTimeline timeline = thresholdHistoryService.timeline(user);
        AnalyticsInputs inputs = rideProfileService.load(userId, from, to);

        Map<LocalDate, Split> splits = new TreeMap<>();
        Map<LocalDate, Integer> counts = new TreeMap<>();
        int withoutData = 0;
        int withoutThreshold = 0;
        // The run profiles histogram() reads (heart rate only): stored ones only. Missing ones are
        // computed in the background and reported as pending, like rides.
        List<CompletedSession> nonCycling = b == IntensityBasis.HEART_RATE
                ? inputs.sessions().stream().filter(s -> !RideProfileService.isCycling(s)).toList()
                : List.of();
        Map<CompletedSession, RunProfile> runProfiles = runProfileService.storedProfilesOf(nonCycling);
        List<String> pendingRuns = RunProfileBackfill.missing(nonCycling);
        if (!pendingRuns.isEmpty()) runProfileBackfill.computeMissing(pendingRuns);
        for (CompletedSession s : inputs.sessions()) {
            Map<Integer, Integer> histogram = histogram(s, b, runProfiles);
            if (histogram == null || histogram.isEmpty()) {
                if (countsForBasis(s, b)) withoutData++;
                continue;
            }
            LocalDate day = s.getCompletedAt().toLocalDate();
            Integer threshold = timeline.valueAt(b == IntensityBasis.POWER ? ThresholdType.FTP : ThresholdType.LTHR, day);
            if (threshold == null || threshold <= 0) {
                withoutThreshold++;
                continue;
            }
            Split split = b == IntensityBasis.POWER
                    ? IntensityDistributionCalculator.split(histogram, RideProfile.POWER_BAND_WATTS, threshold,
                            IntensityDistributionCalculator.POWER_LOWER)
                    : IntensityDistributionCalculator.split(histogram, 1, threshold,
                            IntensityDistributionCalculator.HEART_RATE_LOWER);
            LocalDate week = day.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
            splits.merge(week, split, Split::plus);
            counts.merge(week, 1, Integer::sum);
        }

        List<IntensityZones> weeks = new ArrayList<>();
        Split total = IntensityDistributionCalculator.EMPTY;
        int sessions = 0;
        for (Map.Entry<LocalDate, Split> e : splits.entrySet()) {
            int n = counts.get(e.getKey());
            weeks.add(IntensityDistributionCalculator.zones(e.getKey(), e.getValue(), n));
            total = total.plus(e.getValue());
            sessions += n;
        }
        double lower = b == IntensityBasis.POWER
                ? IntensityDistributionCalculator.POWER_LOWER : IntensityDistributionCalculator.HEART_RATE_LOWER;
        return new IntensityDistributionResponse(from, to, b, (int) Math.round(lower * 100),
                (int) Math.round(IntensityDistributionCalculator.UPPER * 100),
                IntensityDistributionCalculator.zones(null, total, sessions), weeks, withoutData,
                withoutThreshold, inputs.pendingRides() + pendingRuns.size());
    }

    private Map<Integer, Integer> histogram(CompletedSession s, IntensityBasis basis,
                                            Map<CompletedSession, RunProfile> runProfiles) {
        if (RideProfileService.isCycling(s)) {
            RideProfile p = RideProfileService.usableProfile(s);
            if (p == null) return null;
            return basis == IntensityBasis.POWER ? p.powerHistogram() : p.heartRateHistogram();
        }
        if (basis == IntensityBasis.HEART_RATE) {
            RunProfile run = runProfiles.get(s);
            return run == null ? null : run.heartRateHistogram();
        }
        return null;
    }

    /** Whether a session of this sport could appear in the basis at all. */
    private static boolean countsForBasis(CompletedSession s, IntensityBasis basis) {
        if (RideProfileService.isCycling(s)) return true;
        return basis == IntensityBasis.HEART_RATE && "RUNNING".equalsIgnoreCase(s.getSportType());
    }
}
