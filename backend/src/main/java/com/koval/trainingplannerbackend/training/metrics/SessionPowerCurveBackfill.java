package com.koval.trainingplannerbackend.training.metrics;

import com.koval.trainingplannerbackend.club.feed.SessionCompletedEvent;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.fit.FitFileStore;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Computes per-session power curves off the request path. Parsing a FIT file takes tens of
 * milliseconds to seconds (download + decode + mean-max), so the range endpoints
 * ({@link PowerCurveService#getBestPowerCurve}, records) never do it inline: they serve the
 * curves already stored and hand the missing ones to {@link #computeMissing}, flagging their
 * answer as partial. Imports also trigger a computation through {@link #onSessionCompleted}.
 *
 * <p>The curve is written with a single-field {@code $set}, so it never clobbers fields a
 * concurrent full-document save changed. Ids already being computed are skipped.
 */
@Service
public class SessionPowerCurveBackfill {

    private static final Logger log = LoggerFactory.getLogger(SessionPowerCurveBackfill.class);

    /** Upper bound per call, so one huge history does not monopolise the async pool. */
    static final int MAX_PER_CALL = 200;

    private final MongoTemplate mongoTemplate;
    private final FitFileStore fitFileStore;
    private final Set<String> inFlight = ConcurrentHashMap.newKeySet();

    public SessionPowerCurveBackfill(MongoTemplate mongoTemplate, FitFileStore fitFileStore) {
        this.mongoTemplate = mongoTemplate;
        this.fitFileStore = fitFileStore;
    }

    /** Computes and stores the curves of the given sessions in the background. */
    @Async
    public void computeMissing(Collection<String> sessionIds) {
        sessionIds.stream().limit(MAX_PER_CALL).forEach(this::computeQuietly);
    }

    /** A newly saved cycling session with a FIT file gets its curve computed right away. */
    @EventListener
    @Async
    public void onSessionCompleted(SessionCompletedEvent event) {
        CompletedSession session = event.session();
        if (session == null || session.getId() == null) return;
        if (!PowerCurveService.isCycling(session) || session.getPowerCurve() != null) return;
        if (!hasFit(session)) return;
        computeQuietly(session.getId());
    }

    /**
     * Computes one session's curve now and stores it. Returns the curve, or empty when the
     * session has no readable FIT right now (left for a later retry).
     */
    Optional<Map<Integer, Double>> compute(String sessionId) {
        // Projected to what this method and FitFileStore.read use; never saved.
        Query byId = Query.query(Criteria.where("_id").is(sessionId));
        byId.fields().include("sportType", "powerCurve", "fitFileId", "fitGcsObject");
        CompletedSession session = mongoTemplate.findOne(byId, CompletedSession.class);
        if (session == null || !PowerCurveService.isCycling(session) || !hasFit(session)) {
            return Optional.empty();
        }
        if (session.getPowerCurve() != null) return Optional.of(session.getPowerCurve());
        Map<Integer, Double> curve = computeFromFit(session);
        if (curve == null) return Optional.empty();
        // Only fill a missing curve: a FIT replaced meanwhile resets it to null again.
        mongoTemplate.updateFirst(
                Query.query(Criteria.where("_id").is(sessionId).and("powerCurve").is(null)),
                Update.update("powerCurve", curve),
                CompletedSession.class);
        return Optional.of(curve);
    }

    /** Background path: skips a session another background task is already computing. */
    private void computeQuietly(String sessionId) {
        if (!inFlight.add(sessionId)) return;
        try {
            compute(sessionId);
        } catch (RuntimeException e) {
            log.warn("Background power curve computation failed for session {}: {}", sessionId, e.getMessage());
        } finally {
            inFlight.remove(sessionId);
        }
    }

    /** Mean-max curve from the session's FIT file; {@code null} when the file cannot be read right now. */
    Map<Integer, Double> computeFromFit(CompletedSession session) {
        try {
            Optional<byte[]> bytes = fitFileStore.read(session);
            if (bytes.isEmpty()) return null;
            List<Integer> samples = FitPowerExtractor.extractPower(bytes.get());
            return PowerCurveService.computeMeanMaxCurve(samples);
        } catch (Exception e) {
            log.warn("Failed to compute power curve for session {}: {}", session.getId(), e.getMessage());
            return null;
        }
    }

    static boolean hasFit(CompletedSession session) {
        return session.getFitFileId() != null || session.getFitGcsObject() != null;
    }
}
