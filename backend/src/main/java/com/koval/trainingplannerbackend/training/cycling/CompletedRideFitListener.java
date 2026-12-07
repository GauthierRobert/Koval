package com.koval.trainingplannerbackend.training.cycling;

import com.koval.trainingplannerbackend.club.feed.SessionCompletedEvent;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.fit.FitFileStore;
import com.koval.trainingplannerbackend.training.metrics.SessionPowerCurveBackfill;
import org.springframework.context.event.EventListener;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;

import java.util.LinkedHashSet;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Supplier;

/**
 * Background analysis of a newly saved ride: its power curve ({@link SessionPowerCurveBackfill})
 * and its ride profile ({@link RideProfileBackfill}). Both need the FIT file, so the session is
 * loaded once (projected) and the FIT downloaded once for both, on demand.
 *
 * <p>Each computation keeps its own conditional single-field {@code $set}, in-flight guard and
 * error handling: a failure in one (load, download, parse, write) is logged by it and does not
 * prevent the other.
 */
@Component
public class CompletedRideFitListener {

    private final SessionPowerCurveBackfill powerCurveBackfill;
    private final RideProfileBackfill rideProfileBackfill;
    private final MongoTemplate mongoTemplate;
    private final FitFileStore fitFileStore;

    public CompletedRideFitListener(SessionPowerCurveBackfill powerCurveBackfill,
                                    RideProfileBackfill rideProfileBackfill,
                                    MongoTemplate mongoTemplate,
                                    FitFileStore fitFileStore) {
        this.powerCurveBackfill = powerCurveBackfill;
        this.rideProfileBackfill = rideProfileBackfill;
        this.mongoTemplate = mongoTemplate;
        this.fitFileStore = fitFileStore;
    }

    @EventListener
    @Async
    public void onSessionCompleted(SessionCompletedEvent event) {
        CompletedSession saved = event.session();
        if (saved == null || saved.getId() == null) return;
        boolean curve = SessionPowerCurveBackfill.wantsCurve(saved);
        boolean profile = RideProfileService.needsProfile(saved);
        if (!curve && !profile) return;

        String sessionId = saved.getId();
        Supplier<CompletedSession> session = memoize(() -> load(sessionId));
        Function<CompletedSession, Optional<byte[]>> fit = memoizeFit();
        if (curve) powerCurveBackfill.computeQuietly(sessionId, session, fit);
        if (profile) rideProfileBackfill.computeQuietly(sessionId, session, fit);
    }

    /** The fields both computations and FitFileStore.read use; never saved. */
    private CompletedSession load(String sessionId) {
        Set<String> fields = new LinkedHashSet<>(SessionPowerCurveBackfill.PROJECTED_FIELDS);
        fields.addAll(RideProfileBackfill.PROJECTED_FIELDS);
        Query byId = Query.query(Criteria.where("_id").is(sessionId));
        byId.fields().include(fields.toArray(String[]::new));
        return mongoTemplate.findOne(byId, CompletedSession.class);
    }

    /** Reads the FIT on the first call; later calls get the same bytes (or the same failure). */
    private Function<CompletedSession, Optional<byte[]>> memoizeFit() {
        Memo<Optional<byte[]>> memo = new Memo<>();
        return s -> memo.get(() -> fitFileStore.read(s));
    }

    private static <T> Supplier<T> memoize(Supplier<T> supplier) {
        Memo<T> memo = new Memo<>();
        return () -> memo.get(supplier);
    }

    /** Single-threaded memo of a value or of the runtime exception computing it threw. */
    private static final class Memo<T> {
        private boolean done;
        private T value;
        private RuntimeException failure;

        T get(Supplier<T> supplier) {
            if (!done) {
                try {
                    value = supplier.get();
                } catch (RuntimeException e) {
                    failure = e;
                }
                done = true;
            }
            if (failure != null) throw failure;
            return value;
        }
    }
}
