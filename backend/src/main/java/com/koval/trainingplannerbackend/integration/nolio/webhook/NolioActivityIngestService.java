package com.koval.trainingplannerbackend.integration.nolio.webhook;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.integration.activity.ActivityProvider;
import com.koval.trainingplannerbackend.integration.activity.CrossProviderDeduplicationService;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.Optional;

/**
 * Persists a Nolio activity into our history, folding it onto an existing session another app
 * (Strava, Garmin, ...) imported for the same workout.
 *
 * Policy:
 *   - When the user already has a session from another connected app that starts within
 *     +/- 2 min, has the same sport and a similar duration, the Nolio id is attached to that
 *     session (missing metrics are filled in) instead of creating a duplicate row
 *     ({@link CrossProviderDeduplicationService}).
 *   - Otherwise a fresh CompletedSession with nolioActivityId is inserted.
 *   - Replays (same nolioActivityId twice) are idempotent via the unique index
 *     and the by-id lookup below.
 */
@Service
public class NolioActivityIngestService {

    private static final Logger log = LoggerFactory.getLogger(NolioActivityIngestService.class);

    private final CompletedSessionRepository sessionRepository;
    private final CrossProviderDeduplicationService deduplicationService;

    public NolioActivityIngestService(CompletedSessionRepository sessionRepository,
                                      CrossProviderDeduplicationService deduplicationService) {
        this.sessionRepository = sessionRepository;
        this.deduplicationService = deduplicationService;
    }

    public void ingest(User user, CompletedSession candidate) {
        if (candidate.getNolioActivityId() == null) {
            log.warn("Nolio activity payload missing its id - skipping");
            return;
        }

        // Replay: already have this nolio activity stored.
        Optional<CompletedSession> existingNolio = sessionRepository
                .findByUserIdAndNolioActivityId(user.getId(), candidate.getNolioActivityId());
        if (existingNolio.isPresent()) {
            log.debug("Nolio activity {} already ingested for user {}", candidate.getNolioActivityId(), user.getId());
            return;
        }
        mergeOrSave(user, candidate);
    }

    /**
     * Same as {@link #ingest} for a caller that has just looked up
     * {@code findByUserIdAndNolioActivityId} for this activity and found nothing.
     */
    void ingestNotStored(User user, CompletedSession candidate) {
        if (candidate.getNolioActivityId() == null) {
            log.warn("Nolio activity payload missing its id - skipping");
            return;
        }
        mergeOrSave(user, candidate);
    }

    private void mergeOrSave(User user, CompletedSession candidate) {
        if (deduplicationService.mergeIfDuplicate(user.getId(), candidate, ActivityProvider.NOLIO).isPresent()) {
            return;
        }

        candidate.setUserId(user.getId());
        CompletedSession saved = sessionRepository.save(candidate);
        log.info("Ingested Nolio activity {} as new session {} for user {}",
                candidate.getNolioActivityId(), saved.getId(), user.getId());
    }
}
