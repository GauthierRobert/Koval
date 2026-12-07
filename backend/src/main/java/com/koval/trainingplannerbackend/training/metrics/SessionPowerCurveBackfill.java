package com.koval.trainingplannerbackend.training.metrics;

import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.fit.FitFileStore;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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
import java.util.function.Function;
import java.util.function.Supplier;

/**
 * Computes per-session power curves off the request path. Parsing a FIT file takes tens of
 * milliseconds to seconds (download + decode + mean-max), so the range endpoints
 * ({@link PowerCurveService#getBestPowerCurve}, records) never do it inline: they serve the
 * curves already stored and hand the missing ones to {@link #computeMissing}, flagging their
 * answer as partial. Imports also trigger a computation through
 * {@code CompletedRideFitListener}, which reads the FIT once for the curve and the ride profile.
 *
 * <p>The curve is written with a single-field {@code $set}, so it never clobbers fields a
 * concurrent full-document save changed. Ids already being computed are skipped.
 */
@Service
public class SessionPowerCurveBackfill {

    private static final Logger log = LoggerFactory.getLogger(SessionPowerCurveBackfill.class);

    /** Upper bound per call, so one huge history does not monopolise the async pool. */
    static final int MAX_PER_CALL = 200;

    /** Session fields the computation (and FitFileStore.read) needs. */
    public static final List<String> PROJECTED_FIELDS = List.of("sportType", "powerCurve", "fitFileId", "fitGcsObject");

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

    /** Whether a newly saved session should get its curve computed right away. */
    public static boolean wantsCurve(CompletedSession session) {
        return PowerCurveService.isCycling(session) && session.getPowerCurve() == null && hasFit(session);
    }

    /**
     * Computes one session's curve now and stores it. Returns the curve, or empty when the
     * session has no readable FIT right now (left for a later retry).
     */
    Optional<Map<Integer, Double>> compute(String sessionId) {
        return computeLoaded(sessionId, load(sessionId), fitFileStore::read);
    }

    /** The session projected to what {@link #computeLoaded} and FitFileStore.read use; never saved. */
    private CompletedSession load(String sessionId) {
        Query byId = Query.query(Criteria.where("_id").is(sessionId));
        byId.fields().include(PROJECTED_FIELDS.toArray(String[]::new));
        return mongoTemplate.findOne(byId, CompletedSession.class);
    }

    /**
     * {@link #compute} for a session already loaded with at least {@link #PROJECTED_FIELDS},
     * reading its FIT through {@code fit}.
     */
    private Optional<Map<Integer, Double>> computeLoaded(String sessionId, CompletedSession session,
                                                         Function<CompletedSession, Optional<byte[]>> fit) {
        if (session == null || !PowerCurveService.isCycling(session) || !hasFit(session)) {
            return Optional.empty();
        }
        if (session.getPowerCurve() != null) return Optional.of(session.getPowerCurve());
        Map<Integer, Double> curve = computeFromFit(session, fit);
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
        computeQuietly(sessionId, () -> load(sessionId), fitFileStore::read);
    }

    /**
     * Background path for a session (and FIT) that the caller loads, so they can be shared with
     * another computation: {@code session} must yield the session with at least
     * {@link #PROJECTED_FIELDS}. Skips a session another background task is already computing;
     * never throws.
     */
    public void computeQuietly(String sessionId, Supplier<CompletedSession> session,
                               Function<CompletedSession, Optional<byte[]>> fit) {
        if (!inFlight.add(sessionId)) return;
        try {
            computeLoaded(sessionId, session.get(), fit);
        } catch (RuntimeException e) {
            log.warn("Background power curve computation failed for session {}: {}", sessionId, e.getMessage());
        } finally {
            inFlight.remove(sessionId);
        }
    }

    /** Mean-max curve from the session's FIT file; {@code null} when the file cannot be read right now. */
    Map<Integer, Double> computeFromFit(CompletedSession session, Function<CompletedSession, Optional<byte[]>> fit) {
        try {
            Optional<byte[]> bytes = fit.apply(session);
            if (bytes.isEmpty()) return null;
            List<Integer> samples = FitPowerExtractor.extractPower(bytes.get());
            return PowerCurveService.computeMeanMaxCurve(samples);
        } catch (Exception e) {
            log.warn("Failed to compute power curve for session {}: {}", session.getId(), e.getMessage());
            return null;
        }
    }

    public static boolean hasFit(CompletedSession session) {
        return session.getFitFileId() != null || session.getFitGcsObject() != null;
    }
}
