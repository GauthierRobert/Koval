package com.koval.trainingplannerbackend.integration.nolio;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioApiClient;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioSyncStatus;
import com.koval.trainingplannerbackend.training.TrainingRepository;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import com.koval.trainingplannerbackend.training.model.Training;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.mongodb.core.BulkOperations;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * One-off conversion of the Nolio ids a user's data still holds from API v1 (integers)
 * to v2 ids, with {@code GET migration/ids/} (guide section 11, available until
 * 30 June 2027). Runs after the user connects the v2 app:
 * <ul>
 *   <li>planned trainings ({@code nolioRemoteId}) → {@code ptrn_...}; a training we pushed
 *       keeps its link to the same Nolio workout instead of being pushed again as a duplicate;</li>
 *   <li>pushed trainings whose v1 Nolio id was never captured (only the v1 {@code id_partner}
 *       is known) cannot be converted: their link is cleared and the next push creates them;</li>
 *   <li>imported sessions ({@code nolioActivityId}) → {@code trn_...}, so later Nolio updates
 *       and deletions match them.</li>
 * </ul>
 */
@Service
public class NolioLegacyIdMigrationService {

    private static final Logger log = LoggerFactory.getLogger(NolioLegacyIdMigrationService.class);

    private final UserRepository userRepository;
    private final NolioApiClient apiClient;
    private final TrainingRepository trainingRepository;
    private final CompletedSessionRepository sessionRepository;
    private final MongoTemplate mongoTemplate;

    public NolioLegacyIdMigrationService(UserRepository userRepository,
                                         NolioApiClient apiClient,
                                         TrainingRepository trainingRepository,
                                         CompletedSessionRepository sessionRepository,
                                         MongoTemplate mongoTemplate) {
        this.userRepository = userRepository;
        this.apiClient = apiClient;
        this.trainingRepository = trainingRepository;
        this.sessionRepository = sessionRepository;
        this.mongoTemplate = mongoTemplate;
    }

    @Async
    public void migrateAsync(String userId) {
        User user = userRepository.findById(userId).orElse(null);
        if (user == null) return;
        try {
            migrateTrainings(user);
            migrateSessions(user);
        } catch (RuntimeException e) {
            log.warn("Nolio v1→v2 id migration failed for user {}: {}", userId, e.getMessage());
        }
    }

    void migrateTrainings(User user) {
        List<Training> linked = trainingRepository.findNolioLinkedByCreatedBy(user.getId());
        List<Long> v1Ids = new ArrayList<>();
        for (Training training : linked) {
            Long v1 = v1Id(training.getNolioRemoteId());
            if (v1 != null) v1Ids.add(v1);
        }
        Map<Long, String> converted = v1Ids.isEmpty() ? Map.of() : apiClient.migrateIds(user, "planned.event", v1Ids);

        int relinked = 0;
        int cleared = 0;
        for (Training training : linked) {
            boolean pushed = training.getNolioWorkoutId() != null;
            Long v1 = v1Id(training.getNolioRemoteId());
            boolean legacyPush = pushed && v1Id(training.getNolioWorkoutId()) != null;
            if (v1 == null && !legacyPush) continue; // already v2

            String v2 = v1 != null ? converted.get(v1) : null;
            if (v2 != null && v2.startsWith("ptrn_")) {
                training.setNolioRemoteId(v2);
                if (pushed) training.setNolioWorkoutId(v2);
                relinked++;
            } else if (pushed) {
                training.setNolioWorkoutId(null);
                training.setNolioRemoteId(null);
                training.setNolioSyncStatus(NolioSyncStatus.NONE);
                training.setNolioSyncError(null);
                cleared++;
            } else {
                training.setNolioRemoteId(null); // imported, gone from Nolio: keep it as a plain Koval training
                cleared++;
            }
            trainingRepository.save(training);
        }
        if (relinked + cleared > 0) {
            log.info("Nolio id migration for user {}: {} trainings relinked, {} unlinked", user.getId(), relinked, cleared);
        }
    }

    void migrateSessions(User user) {
        List<Long> v1Ids = sessionRepository.findNolioActivityIdsByUserId(user.getId()).stream()
                .map(s -> v1Id(s.getNolioActivityId()))
                .filter(java.util.Objects::nonNull)
                .toList();
        if (v1Ids.isEmpty()) return;
        Map<Long, String> converted = apiClient.migrateIds(user, "real.event", v1Ids);
        int relinked = 0;
        if (!converted.isEmpty()) {
            // One ordered round trip: like the former one-by-one updates, it stops at the first
            // failure (e.g. a v2 id already held by another session), keeping the updates before it.
            BulkOperations bulk = mongoTemplate.bulkOps(BulkOperations.BulkMode.ORDERED, CompletedSession.class);
            for (Map.Entry<Long, String> entry : converted.entrySet()) {
                bulk.updateOne(new Query(Criteria.where("userId").is(user.getId())
                                .and("nolioActivityId").is(String.valueOf(entry.getKey()))),
                        new Update().set("nolioActivityId", entry.getValue()));
            }
            relinked = bulk.execute().getMatchedCount();
        }
        log.info("Nolio id migration for user {}: {} of {} sessions relinked", user.getId(), relinked, v1Ids.size());
    }

    /** v1 ids are integers; v2 ids are prefixed strings. */
    static Long v1Id(String id) {
        if (id == null || id.isBlank()) return null;
        try {
            return Long.parseLong(id);
        } catch (NumberFormatException e) {
            return null;
        }
    }
}
