package com.koval.trainingplannerbackend.training.cycling;

import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/**
 * Reads a user's sessions for cross-session analytics, with the ride profiles stored so far.
 * Rides still missing a current profile are queued for {@link RideProfileBackfill} and counted,
 * so callers can tell the athlete that more data is on its way.
 */
@Service
public class RideProfileService {

    private final CompletedSessionRepository sessionRepository;
    private final RideProfileBackfill backfill;

    public RideProfileService(CompletedSessionRepository sessionRepository, RideProfileBackfill backfill) {
        this.sessionRepository = sessionRepository;
        this.backfill = backfill;
    }

    /**
     * Sessions of every sport completed between the two days (inclusive), oldest first.
     *
     * @param sessions     the sessions, block summaries left out
     * @param pendingRides rides whose profile is being computed in the background
     */
    public record AnalyticsInputs(List<CompletedSession> sessions, int pendingRides) {}

    public AnalyticsInputs load(String userId, LocalDate from, LocalDate to) {
        return queueMissing(sessionRepository.findAnalyticsInputs(
                userId, from.atStartOfDay(), to.plusDays(1).atStartOfDay()));
    }

    /**
     * {@link #load} keeping only the rides ({@link #isCycling}), filtered by the query: the same
     * rides in the same order, the same profiles queued and the same {@code pendingRides} (only
     * rides ever need a profile).
     */
    public AnalyticsInputs loadRides(String userId, LocalDate from, LocalDate to) {
        AnalyticsInputs inputs = queueMissing(sessionRepository.findCyclingAnalyticsInputs(
                userId, from.atStartOfDay(), to.plusDays(1).atStartOfDay()));
        // Safety net: the query already applies the same predicate.
        List<CompletedSession> rides = inputs.sessions().stream().filter(RideProfileService::isCycling).toList();
        return new AnalyticsInputs(rides, inputs.pendingRides());
    }

    private AnalyticsInputs queueMissing(List<CompletedSession> found) {
        List<CompletedSession> sessions = found.stream()
                .filter(s -> s.getCompletedAt() != null)
                .toList();
        List<String> missing = new ArrayList<>();
        for (CompletedSession s : sessions) {
            if (needsProfile(s)) missing.add(s.getId());
        }
        if (!missing.isEmpty()) backfill.computeMissing(missing);
        return new AnalyticsInputs(sessions, missing.size());
    }

    /** The stored profile when it is current and holds data, else null. */
    public static RideProfile usableProfile(CompletedSession session) {
        RideProfile p = session.getRideProfile();
        return p != null && p.isCurrent() && p.hasData() ? p : null;
    }

    static boolean needsProfile(CompletedSession session) {
        if (!isCycling(session) || !hasFit(session)) return false;
        RideProfile p = session.getRideProfile();
        return p == null || !p.isCurrent();
    }

    /** Legacy sessions without a sport are rides, as for the power curve. */
    public static boolean isCycling(CompletedSession session) {
        String sport = session.getSportType();
        return sport == null || "CYCLING".equalsIgnoreCase(sport);
    }

    public static boolean hasFit(CompletedSession session) {
        return session.getFitFileId() != null || session.getFitGcsObject() != null;
    }
}
