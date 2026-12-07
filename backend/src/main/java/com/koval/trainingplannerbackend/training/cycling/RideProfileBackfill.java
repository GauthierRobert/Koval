package com.koval.trainingplannerbackend.training.cycling;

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
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Computes ride profiles off the request path, like the power curves: range endpoints serve the
 * profiles already stored and hand the missing ones to {@link #computeMissing}; a newly saved
 * ride is profiled through {@link #onSessionCompleted}.
 *
 * <p>The profile is written with a single-field {@code $set} that only replaces a missing or
 * outdated one, so it never clobbers fields a concurrent full-document save changed.
 */
@Service
public class RideProfileBackfill {

    private static final Logger log = LoggerFactory.getLogger(RideProfileBackfill.class);

    /** Upper bound per call, so one huge history does not monopolise the async pool. */
    static final int MAX_PER_CALL = 200;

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

    /** A newly saved ride with a FIT file gets its profile computed right away. */
    @EventListener
    @Async
    public void onSessionCompleted(SessionCompletedEvent event) {
        CompletedSession session = event.session();
        if (session == null || session.getId() == null) return;
        if (!RideProfileService.needsProfile(session)) return;
        computeQuietly(session.getId());
    }

    /** Computes one ride's profile now and stores it; empty when the FIT cannot be read right now. */
    Optional<RideProfile> compute(String sessionId) {
        // Projected to what this method and FitFileStore.read use; never saved.
        Query byId = Query.query(Criteria.where("_id").is(sessionId));
        byId.fields().include("sportType", "rideProfile", "fitFileId", "fitGcsObject");
        CompletedSession session = mongoTemplate.findOne(byId, CompletedSession.class);
        if (session == null || !RideProfileService.isCycling(session) || !RideProfileService.hasFit(session)) {
            return Optional.empty();
        }
        RideProfile existing = session.getRideProfile();
        if (existing != null && existing.isCurrent()) return Optional.of(existing);
        RideProfile computed = computeFromFit(session);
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
        if (!inFlight.add(sessionId)) return;
        try {
            compute(sessionId);
        } catch (RuntimeException e) {
            log.warn("Background ride profile computation failed for session {}: {}", sessionId, e.getMessage());
        } finally {
            inFlight.remove(sessionId);
        }
    }

    /** Profile from the session's FIT file; {@code null} when the file cannot be read right now. */
    RideProfile computeFromFit(CompletedSession session) {
        try {
            Optional<byte[]> bytes = fitFileStore.read(session);
            return bytes.map(b -> RideProfileCalculator.compute(FitRideExtractor.extract(b))).orElse(null);
        } catch (Exception e) {
            log.warn("Failed to compute ride profile for session {}: {}", session.getId(), e.getMessage());
            return null;
        }
    }
}
