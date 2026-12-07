package com.koval.trainingplannerbackend.integration.nolio.webhook;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.integration.nolio.NolioObjects;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioOAuthService;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.Optional;

/**
 * Keeps completed sessions in step with Nolio realized trainings
 * ({@code real.training.created|updated|deleted}). The v2 event carries the training
 * itself, so no API call is needed; deletions only carry the {@code trn_} id.
 */
@Service
public class NolioSessionSyncService {

    private static final Logger log = LoggerFactory.getLogger(NolioSessionSyncService.class);

    private final UserRepository userRepository;
    private final NolioSessionImportMapper mapper;
    private final NolioActivityIngestService ingestService;
    private final CompletedSessionRepository sessionRepository;

    public NolioSessionSyncService(UserRepository userRepository,
                                   NolioSessionImportMapper mapper,
                                   NolioActivityIngestService ingestService,
                                   CompletedSessionRepository sessionRepository) {
        this.userRepository = userRepository;
        this.mapper = mapper;
        this.ingestService = ingestService;
        this.sessionRepository = sessionRepository;
    }

    void handle(NolioWebhookEvent event) {
        String trainingId = event.objectId();
        if (trainingId == null) return;
        if (event.isDeletion()) {
            sessionRepository.findByNolioActivityId(trainingId).stream()
                    .filter(session -> event.concerns(session.getUserId()))
                    .forEach(session -> delete(session, trainingId));
            return;
        }
        for (String nolioUserId : NolioObjects.userIds(event.object())) {
            userRepository.findByNolioUserId(nolioUserId)
                    .filter(NolioOAuthService::isConnected)
                    .filter(user -> event.concerns(user.getId()))
                    .ifPresentOrElse(user -> upsert(user, event),
                            () -> log.debug("Nolio training {} for unlinked user {}: skipped", trainingId, nolioUserId));
        }
    }

    private void upsert(User user, NolioWebhookEvent event) {
        CompletedSession mapped = mapper.map(user, event.object());
        Optional<CompletedSession> existing = sessionRepository
                .findByUserIdAndNolioActivityId(user.getId(), mapped.getNolioActivityId());
        if (existing.isPresent()) {
            CompletedSession session = existing.get();
            mapper.applyUpdate(session, mapped);
            sessionRepository.save(session);
            log.info("Refreshed session {} from Nolio training {}", session.getId(), mapped.getNolioActivityId());
        } else {
            ingestService.ingestNotStored(user, mapped);
        }
    }

    /** A session merged with a Strava import only loses its Nolio link; pure Nolio sessions are removed. */
    private void delete(CompletedSession session, String trainingId) {
        if (session.getStravaActivityId() != null) {
            session.setNolioActivityId(null);
            sessionRepository.save(session);
            log.info("Unlinked Nolio training {} from Strava-backed session {}", trainingId, session.getId());
        } else {
            sessionRepository.delete(session);
            log.info("Deleted session {} after Nolio training {} was removed", session.getId(), trainingId);
        }
    }
}
