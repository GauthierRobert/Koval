package com.koval.trainingplannerbackend.training.history;

import com.koval.trainingplannerbackend.auth.ThresholdReferenceChangedEvent;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.auth.threshold.ThresholdHistoryService;
import com.koval.trainingplannerbackend.auth.threshold.ThresholdTimeline;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.data.mongodb.core.BulkOperations;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Objects;

/**
 * Recomputes TSS/IF on sessions whose metrics could not be derived from power or pace when they
 * were ingested — typically history imported before the athlete set FTP/FTPace/CSS (tss = null),
 * or sessions estimated from heart rate, TRIMP or RPE because no power/pace reference was available.
 *
 * <p>Triggered by {@link ThresholdReferenceChangedEvent} so that setting a threshold reference
 * (heart-rate references included) retroactively fills the volume graphs and PMC, which aggregate
 * the persisted {@code tss} field. Each session is measured against the thresholds valid on its
 * date ({@link ThresholdTimeline}). Sessions that already carry a power/pace-derived TSS are never
 * touched: TSS is intentionally computed against the reference in effect at ingest time.
 */
@Service
public class SessionMetricsBackfillService {

    private static final Logger log = LoggerFactory.getLogger(SessionMetricsBackfillService.class);

    private final CompletedSessionRepository sessionRepository;
    private final UserRepository userRepository;
    private final AnalyticsService analyticsService;
    private final ThresholdHistoryService thresholdHistoryService;
    private final MongoTemplate mongoTemplate;

    public SessionMetricsBackfillService(CompletedSessionRepository sessionRepository,
                                         UserRepository userRepository,
                                         AnalyticsService analyticsService,
                                         ThresholdHistoryService thresholdHistoryService,
                                         MongoTemplate mongoTemplate) {
        this.sessionRepository = sessionRepository;
        this.userRepository = userRepository;
        this.analyticsService = analyticsService;
        this.thresholdHistoryService = thresholdHistoryService;
        this.mongoTemplate = mongoTemplate;
    }

    @EventListener
    @Async
    public void onThresholdReferenceChanged(ThresholdReferenceChangedEvent event) {
        try {
            backfillMissingMetrics(event.userId());
        } catch (Exception e) {
            log.error("TSS backfill failed for user {}: {}", event.userId(), e.getMessage(), e);
        }
    }

    /**
     * Recompute metrics on every backfill candidate session and persist the ones that changed.
     * Refreshes the user's CTL/ATL/TSB afterwards, since those are EMAs over persisted TSS.
     */
    public void backfillMissingMetrics(String userId) {
        User user = userRepository.findById(userId).orElse(null);
        if (user == null) return;

        // Projected to the fields the recompute reads: never saved, the changes go out as $set.
        List<CompletedSession> candidates = sessionRepository.findMetricsBackfillInputsByUserId(userId);
        if (candidates.isEmpty()) return;
        ThresholdTimeline timeline = thresholdHistoryService.timeline(user);
        List<CompletedSession> changed = candidates.stream()
                .filter(session -> recomputeMetrics(session, timeline))
                .toList();
        long updated = changed.size();
        if (updated > 0) {
            BulkOperations bulk = mongoTemplate.bulkOps(BulkOperations.BulkMode.ORDERED, CompletedSession.class);
            for (CompletedSession session : changed) {
                bulk.updateOne(Query.query(Criteria.where("_id").is(session.getId())), loadUpdate(session));
            }
            bulk.execute();
        }

        if (updated > 0) {
            analyticsService.recomputeAndSaveUserLoad(userId);
            log.info("Backfilled TSS/IF on {} session(s) for user {}", updated, userId);
        }
    }

    /**
     * The four fields {@link #recomputeMetrics} writes. A changed session always carries a
     * computed load, so all four are set (a full save would have written the same values).
     */
    private static Update loadUpdate(CompletedSession session) {
        return new Update()
                .set("tss", session.getTss())
                .set("intensityFactor", session.getIntensityFactor())
                .set("tssFromRpe", session.getTssFromRpe())
                .set("tssSource", session.getTssSource());
    }

    /**
     * Clears the session's metrics and re-runs the standard computation against the thresholds
     * valid on the session date. Restores the previous values when the recompute yields nothing
     * (never erases data) and reports whether anything actually changed.
     */
    private boolean recomputeMetrics(CompletedSession session, ThresholdTimeline timeline) {
        Double previousTss = session.getTss();
        Double previousIf = session.getIntensityFactor();
        Boolean previousFromRpe = session.getTssFromRpe();
        TssSource previousSource = session.getTssSource();

        session.setTss(null);
        session.setIntensityFactor(null);
        analyticsService.computeAndAttachMetricsWith(session,
                timeline.at(session.getCompletedAt() != null ? session.getCompletedAt().toLocalDate() : null));

        if (session.getTss() == null) {
            session.setTss(previousTss);
            session.setIntensityFactor(previousIf);
            session.setTssFromRpe(previousFromRpe);
            session.setTssSource(previousSource);
            return false;
        }

        return !Objects.equals(previousTss, session.getTss())
                || !Objects.equals(previousIf, session.getIntensityFactor())
                || (previousSource != null && previousSource != session.getTssSource());
    }
}
