package com.koval.trainingplannerbackend.training.history;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.data.mongodb.core.mapping.event.BeforeConvertCallback;
import org.springframework.stereotype.Component;

/**
 * Keeps {@link AlignmentScore#getAutoScore()} in step with every save of a session: sessions are
 * linked, unlinked and re-measured from many places (uploads, provider imports, manual links, FIT
 * recomputes), so the automatic alignment is computed here rather than at each of them.
 */
@Component
class AlignmentAutoScoreCallback implements BeforeConvertCallback<CompletedSession> {

    private static final Logger log = LoggerFactory.getLogger(AlignmentAutoScoreCallback.class);

    private final AlignmentAutoScorer scorer;

    AlignmentAutoScoreCallback(AlignmentAutoScorer scorer) {
        this.scorer = scorer;
    }

    @Override
    public CompletedSession onBeforeConvert(CompletedSession session, String collection) {
        try {
            scorer.apply(session);
        } catch (DataAccessException e) {
            // Never fail the save over the alignment: the next save of the session sets it.
            log.warn("Could not compute the plan alignment of session {}: {}", session.getId(), e.getMessage());
        }
        return session;
    }
}
