package com.koval.trainingplannerbackend.training.analytics;

import com.koval.trainingplannerbackend.training.analytics.dto.ExplorerResponse;
import com.koval.trainingplannerbackend.training.analytics.dto.ExplorerSession;
import com.koval.trainingplannerbackend.training.cycling.RideProfileService;
import com.koval.trainingplannerbackend.training.cycling.RideProfileService.AnalyticsInputs;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.RaceRole;
import com.koval.trainingplannerbackend.training.running.RunProfile;
import com.koval.trainingplannerbackend.training.running.RunProfileBackfill;
import com.koval.trainingplannerbackend.training.running.RunProfileService;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Serves the metric explorer: every session of a range with every {@link ExplorerMetric} it has.
 * The client filters and charts; the server only reads stored fields and profiles.
 */
@Service
public class ExplorerService {

    private final RideProfileService rideProfileService;
    private final RunProfileService runProfileService;
    private final RunProfileBackfill runProfileBackfill;

    public ExplorerService(RideProfileService rideProfileService, RunProfileService runProfileService,
                           RunProfileBackfill runProfileBackfill) {
        this.rideProfileService = rideProfileService;
        this.runProfileService = runProfileService;
        this.runProfileBackfill = runProfileBackfill;
    }

    public ExplorerResponse sessions(String userId, LocalDate from, LocalDate to) {
        AnalyticsRange.validate(from, to);
        AnalyticsInputs inputs = rideProfileService.load(userId, from, to);
        // Stored run profiles only: missing ones are computed in the background and reported as
        // pending with the rides, so the page polls until they appear (no FIT parsing in the request).
        Map<CompletedSession, RunProfile> runProfiles = runProfileService.storedProfilesOf(inputs.sessions());
        List<String> pendingRuns = RunProfileBackfill.missing(inputs.sessions());
        if (!pendingRuns.isEmpty()) runProfileBackfill.computeMissing(pendingRuns);
        List<ExplorerSession> rows = inputs.sessions().stream()
                .map(s -> toRow(s, runProfiles.get(s)))
                .toList();
        List<String> keys = Arrays.stream(ExplorerMetric.values()).map(ExplorerMetric::key).toList();
        return new ExplorerResponse(from, to, keys, rows, inputs.pendingRides() + pendingRuns.size());
    }

    private ExplorerSession toRow(CompletedSession s, RunProfile run) {
        ExplorerMetric.Context ctx = new ExplorerMetric.Context(s, RideProfileService.usableProfile(s),
                run != null && run.paceCurve() != null && !run.paceCurve().isEmpty() ? run : null);
        Map<String, Double> metrics = new LinkedHashMap<>();
        for (ExplorerMetric m : ExplorerMetric.values()) {
            Double v = m.read(ctx);
            if (v != null) metrics.put(m.key(), v);
        }
        String sport = s.getSportType() == null ? "CYCLING" : s.getSportType().toUpperCase();
        boolean race = s.getRaceId() != null && s.getRaceRole() == RaceRole.RACE;
        return new ExplorerSession(s.getId(), s.getCompletedAt(), sport, s.getTitle(), race, metrics);
    }
}
