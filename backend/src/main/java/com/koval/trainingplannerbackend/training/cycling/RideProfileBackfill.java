package com.koval.trainingplannerbackend.training.cycling;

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
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import java.util.function.Supplier;

/**
 * Computes ride profiles off the request path, like the power curves: range endpoints serve the
 * profiles already stored and hand the missing ones to {@link #computeMissing}; a newly saved
 * ride is profiled through {@link CompletedRideFitListener}, which reads the FIT once for the
 * profile and the power curve.
 *
 * <p>The profile is written with a single-field {@code $set} that only replaces a missing or
 * outdated one, so it never clobbers fields a concurrent full-document save changed.
 */
@Service
public class RideProfileBackfill {

    private static final Logger log = LoggerFactory.getLogger(RideProfileBackfill.class);

    /** Upper bound per call, so one huge history does not monopolise the async pool. */
    static final int MAX_PER_CALL = 200;

    /** Session fields the computation (and FitFileStore.read) needs. */
    static final List<String> PROJECTED_FIELDS = List.of("sportType", "rideProfile", "fitFileId", "fitGcsObject");

    private final MongoTemplate mongoTemplate;
    private final FitFileStore fitFileStore;
    private final Set<String> inFlight = ConcurrentHashMap.newKeySet();

    public RideProfileBackfill(MongoTemplate mongoTemplate, FitFileStore fitFileStore) {
        this.mongoTemplate = mongoTemplate;
        this.fitFileStore = fitFileStore;
    }

    /** Computes and stores the profiles of the given sessions in the background. */
    @Async
    public void computeMissing(Collection<String> sessionIds) {
        sessionIds.stream().limit(MAX_PER_CALL).forEach(this::computeQuietly);
    }

    /** Computes one ride's profile now and stores it; empty when the FIT cannot be read right now. */
    Optional<RideProfile> compute(String sessionId) {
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
    private Optional<RideProfile> computeLoaded(String sessionId, CompletedSession session,
                                                Function<CompletedSession, Optional<byte[]>> fit) {
        if (session == null || !RideProfileService.isCycling(session) || !RideProfileService.hasFit(session)) {
            return Optional.empty();
        }
        RideProfile existing = session.getRideProfile();
        if (existing != null && existing.isCurrent()) return Optional.of(existing);
        RideProfile computed = computeFromFit(session, fit);
        if (computed == null) return Optional.empty();
        Criteria missingOrOutdated = new Criteria().orOperator(
                Criteria.where("rideProfile").is(null),
                Criteria.where("rideProfile.version").lt(RideProfile.CURRENT_VERSION));
        mongoTemplate.updateFirst(
                Query.query(new Criteria().andOperator(Criteria.where("_id").is(sessionId), missingOrOutdated)),
                Update.update("rideProfile", computed),
                CompletedSession.class);
        return Optional.of(computed);
    }

    private void computeQuietly(String sessionId) {
        computeQuietly(sessionId, () -> load(sessionId), fitFileStore::read);
    }

    /**
     * Background path for a session (and FIT) that the caller loads, so they can be shared with
     * another computation: {@code session} must yield the session with at least
     * {@link #PROJECTED_FIELDS}. Skips a session another background task is already computing;
     * never throws.
     */
    void computeQuietly(String sessionId, Supplier<CompletedSession> session,
                        Function<CompletedSession, Optional<byte[]>> fit) {
        if (!inFlight.add(sessionId)) return;
        try {
            computeLoaded(sessionId, session.get(), fit);
        } catch (RuntimeException e) {
            log.warn("Background ride profile computation failed for session {}: {}", sessionId, e.getMessage());
        } finally {
            inFlight.remove(sessionId);
        }
    }

    /** Profile from the session's FIT file; {@code null} when the file cannot be read right now. */
    RideProfile computeFromFit(CompletedSession session, Function<CompletedSession, Optional<byte[]>> fit) {
        try {
            Optional<byte[]> bytes = fit.apply(session);
            return bytes.map(b -> RideProfileCalculator.compute(FitRideExtractor.extract(b))).orElse(null);
        } catch (Exception e) {
            log.warn("Failed to compute ride profile for session {}: {}", session.getId(), e.getMessage());
            return null;
        }
    }
}
