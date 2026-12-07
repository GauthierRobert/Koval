package com.koval.trainingplannerbackend.integration.activity;

import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.SessionFitFileService;
import com.koval.trainingplannerbackend.training.history.SessionService;
import com.koval.trainingplannerbackend.training.history.fit.FitFileStore;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.Optional;
import java.util.function.Supplier;

/**
 * The common tail of every activity import (history backfill or webhook): merge the mapped
 * activity into the session another app already imported for the same workout, or save it as a
 * new session; then attach the provider's FIT file when the session has none yet.
 *
 * <p>Provider-specific steps (finding the user, skipping ids already imported, mapping, updating
 * the last-sync time) stay in each provider's sync service.
 */
@Service
public class ActivityImporter {

    private static final Logger log = LoggerFactory.getLogger(ActivityImporter.class);

    private final CrossProviderDeduplicationService deduplicationService;
    private final SessionService sessionService;
    private final FitFileStore fitFileStore;
    private final SessionFitFileService fitFileService;

    public ActivityImporter(CrossProviderDeduplicationService deduplicationService,
                            SessionService sessionService,
                            FitFileStore fitFileStore,
                            SessionFitFileService fitFileService) {
        this.deduplicationService = deduplicationService;
        this.sessionService = sessionService;
        this.fitFileStore = fitFileStore;
        this.fitFileService = fitFileService;
    }

    /**
     * Merges or saves {@code mapped} (see {@link #saveOrMerge}), then downloads and attaches the FIT
     * file from {@code fitSource} (null when the provider has none) when the session has no FIT yet.
     * A FIT failure is logged, never thrown.
     */
    public Outcome importActivity(String userId, CompletedSession mapped, ActivityProvider provider,
                                  boolean notifyUser, Supplier<Optional<byte[]>> fitSource) {
        Optional<CompletedSession> merged = deduplicationService.mergeIfDuplicate(userId, mapped, provider);
        if (merged.isPresent()) {
            CompletedSession session = merged.get();
            return new Outcome(fitSource == null ? session : attachFitIfMissing(session, provider, fitSource), true);
        }
        // A new session recomputes the athlete's training load on save and again once its FIT
        // metrics are known: defer both to a single recompute when the import ends.
        return sessionService.importInBulk(userId, () -> {
            CompletedSession saved = sessionService.saveSession(mapped, userId, notifyUser);
            return new Outcome(fitSource == null ? saved : attachFitIfMissing(saved, provider, fitSource), false);
        });
    }

    /**
     * Attaches {@code provider}'s id to the existing session of the same workout when there is one
     * (no new session, no notification), otherwise saves {@code mapped} as a new session.
     */
    public Outcome saveOrMerge(String userId, CompletedSession mapped, ActivityProvider provider, boolean notifyUser) {
        Optional<CompletedSession> merged = deduplicationService.mergeIfDuplicate(userId, mapped, provider);
        if (merged.isPresent()) return new Outcome(merged.get(), true);
        return new Outcome(sessionService.saveSession(mapped, userId, notifyUser), false);
    }

    /** Stores the FIT and recomputes the metrics when {@code session} has no FIT yet. Never throws. */
    public CompletedSession attachFitIfMissing(CompletedSession session, ActivityProvider provider,
                                               Supplier<Optional<byte[]>> fitSource) {
        if (session.getFitFileId() != null || session.getFitGcsObject() != null) return session;
        try {
            Optional<byte[]> fit = fitSource.get();
            if (fit.isEmpty()) return session;
            fitFileStore.store(session, fit.get());
            return fitFileService.recomputeMetricsAfterFitChange(session, fit.get());
        } catch (RuntimeException e) {
            log.warn("Failed to store FIT for {} activity {}: {}", provider, provider.idOf(session), e.getMessage());
            return session;
        }
    }

    /** The resulting session, and whether it was an existing session the activity was merged into. */
    public record Outcome(CompletedSession session, boolean merged) {}
}
