package com.koval.trainingplannerbackend.training.running;

import com.koval.trainingplannerbackend.training.history.CompletedSession;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Computes run profiles off the request path, like {@code RideProfileBackfill} for rides: the
 * cross-session analytics (explorer, intensity distribution) serve the profiles already stored,
 * hand the missing ones here and report them as pending, so a long range never downloads and
 * parses dozens of FIT files while the athlete waits.
 */
@Service
public class RunProfileBackfill {

    private static final Logger log = LoggerFactory.getLogger(RunProfileBackfill.class);

    /** Upper bound per call, so one huge history does not monopolise the async pool. */
    static final int MAX_PER_CALL = 200;

    /** Session fields the computation (and FitFileStore.read) needs. */
    private static final String[] PROJECTED_FIELDS = {"sportType", "runProfile", "fitFileId", "fitGcsObject"};

    private final RunProfileService runProfileService;
    private final MongoTemplate mongoTemplate;
    private final Set<String> inFlight = ConcurrentHashMap.newKeySet();

    public RunProfileBackfill(RunProfileService runProfileService, MongoTemplate mongoTemplate) {
        this.runProfileService = runProfileService;
        this.mongoTemplate = mongoTemplate;
    }

    /** Computes and stores the profiles of the given runs in the background. */
    @Async
    public void computeMissing(Collection<String> sessionIds) {
        sessionIds.stream().limit(MAX_PER_CALL).forEach(this::computeQuietly);
    }

    private void computeQuietly(String sessionId) {
        if (!inFlight.add(sessionId)) return; // another request already queued this run
        try {
            Query byId = Query.query(Criteria.where("_id").is(sessionId));
            byId.fields().include(PROJECTED_FIELDS);
            CompletedSession session = mongoTemplate.findOne(byId, CompletedSession.class);
            if (session != null) runProfileService.profileOf(session);
        } catch (RuntimeException e) {
            log.warn("Background run profile computation failed for session {}: {}", sessionId, e.getMessage());
        } finally {
            inFlight.remove(sessionId);
        }
    }

    /** Ids of the runs among {@code sessions} whose profile is missing or outdated. */
    public static List<String> missing(Collection<CompletedSession> sessions) {
        return sessions.stream()
                .filter(s -> s != null && RunProfileService.RUNNING.equalsIgnoreCase(s.getSportType()))
                .filter(RunProfileService::needsComputation)
                .map(CompletedSession::getId)
                .toList();
    }
}
