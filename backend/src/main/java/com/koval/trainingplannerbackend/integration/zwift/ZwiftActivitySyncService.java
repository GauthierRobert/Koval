package com.koval.trainingplannerbackend.integration.zwift;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.integration.activity.ActivityImporter;
import com.koval.trainingplannerbackend.integration.activity.ActivityProvider;
import com.koval.trainingplannerbackend.integration.activity.ImportedActivityLookup;
import com.koval.trainingplannerbackend.integration.activity.SyncResult;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import com.koval.trainingplannerbackend.training.history.SessionService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
public class ZwiftActivitySyncService {

    private static final Logger log = LoggerFactory.getLogger(ZwiftActivitySyncService.class);

    private final ZwiftApiClient zwiftApiClient;
    private final ZwiftActivityMapper mapper = new ZwiftActivityMapper();
    private final CompletedSessionRepository sessionRepository;
    private final SessionService sessionService;
    private final UserRepository userRepository;
    private final ActivityImporter importer;
    private final ImportedActivityLookup importedActivityLookup;

    public ZwiftActivitySyncService(ZwiftApiClient zwiftApiClient,
                                     CompletedSessionRepository sessionRepository,
                                     SessionService sessionService,
                                     UserRepository userRepository,
                                     ActivityImporter importer,
                                     ImportedActivityLookup importedActivityLookup) {
        this.zwiftApiClient = zwiftApiClient;
        this.sessionRepository = sessionRepository;
        this.sessionService = sessionService;
        this.userRepository = userRepository;
        this.importer = importer;
        this.importedActivityLookup = importedActivityLookup;
    }

    public SyncResult importHistory(String userId) {
        return sessionService.importInBulk(userId, () -> doImportHistory(userId));
    }

    private SyncResult doImportHistory(String userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        if (user.getZwiftAccessToken() == null || user.getZwiftAccessToken().isBlank()) {
            throw new IllegalStateException("Zwift is not connected for this user");
        }

        List<Map<String, Object>> activities = zwiftApiClient.fetchActivities(user, 50);

        Set<String> existingIds = importedActivityLookup.find(userId, ActivityProvider.ZWIFT,
                activities.stream().map(activity -> String.valueOf(activity.get("id"))).toList()).mine();

        int skippedDuplicates = 0;
        int skippedErrors = 0;
        List<CompletedSession> importedSessions = new ArrayList<>();

        for (Map<String, Object> activity : activities) {
            String zwiftId = String.valueOf(activity.get("id"));

            if (existingIds.contains(zwiftId)) {
                skippedDuplicates++;
                continue;
            }

            try {
                CompletedSession session = mapper.map(activity);
                ActivityImporter.Outcome outcome = importer.saveOrMerge(userId, session, ActivityProvider.ZWIFT, false);
                if (outcome.merged()) {
                    skippedDuplicates++;
                    continue;
                }
                CompletedSession saved = outcome.session();
                importedSessions.add(saved);
            } catch (RuntimeException e) {
                log.warn("Failed to import Zwift activity {}: {}", zwiftId, e.getMessage());
                skippedErrors++;
            }
        }

        user.setZwiftLastSyncAt(LocalDateTime.now());
        userRepository.save(user);

        return new SyncResult(activities.size(), importedSessions.size(), skippedDuplicates, skippedErrors);
    }

}
