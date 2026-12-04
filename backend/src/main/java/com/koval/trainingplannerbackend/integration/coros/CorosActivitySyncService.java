package com.koval.trainingplannerbackend.integration.coros;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import com.koval.trainingplannerbackend.training.history.SessionFitFileService;
import com.koval.trainingplannerbackend.training.history.SessionService;
import com.koval.trainingplannerbackend.training.history.fit.FitFileStore;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Imports COROS activities into CompletedSession storage, from the manual history backfill and
 * from webhook pushes. Each record's {@code fitUrl} is downloaded so the regular FIT pipeline
 * computes power/HR/pace metrics. Dedupes on the COROS {@code labelId}.
 */
@Service
public class CorosActivitySyncService {

    private static final Logger log = LoggerFactory.getLogger(CorosActivitySyncService.class);
    private static final Pattern LABEL_ID = Pattern.compile("^[A-Za-z0-9_-]{1,64}$");

    private final CorosOAuthService oauthService;
    private final CorosApiClient apiClient;
    private final CorosActivityMapper mapper = new CorosActivityMapper();
    private final CompletedSessionRepository sessionRepository;
    private final SessionService sessionService;
    private final SessionFitFileService fitFileService;
    private final FitFileStore fitFileStore;
    private final UserRepository userRepository;

    public CorosActivitySyncService(CorosOAuthService oauthService,
                                    CorosApiClient apiClient,
                                    CompletedSessionRepository sessionRepository,
                                    SessionService sessionService,
                                    SessionFitFileService fitFileService,
                                    FitFileStore fitFileStore,
                                    UserRepository userRepository) {
        this.oauthService = oauthService;
        this.apiClient = apiClient;
        this.sessionRepository = sessionRepository;
        this.sessionService = sessionService;
        this.fitFileService = fitFileService;
        this.fitFileStore = fitFileStore;
        this.userRepository = userRepository;
    }

    /** Imports the last 30 days (one COROS request window). Idempotent. */
    public SyncResult importHistory(String userId) {
        return sessionService.importInBulk(userId, () -> doImportHistory(userId));
    }

    private SyncResult doImportHistory(String userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        if (user.getCorosOpenId() == null) {
            throw new IllegalStateException("COROS is not connected for this user");
        }
        String token = oauthService.ensureValidToken(user);
        LocalDate end = LocalDate.now(ZoneOffset.UTC);
        LocalDate start = end.minusDays(CorosApiClient.MAX_RANGE_DAYS - 1L);
        List<Map<String, Object>> records = apiClient.listActivities(token, user.getCorosOpenId(), start, end);

        Set<String> existing = sessionRepository.findCorosActivityIdsByUserId(userId).stream()
                .map(CompletedSession::getCorosActivityId)
                .collect(Collectors.toSet());

        int imported = 0;
        int duplicates = 0;
        int errors = 0;
        for (Map<String, Object> record : records) {
            String labelId = labelId(record);
            if (labelId == null) {
                errors++;
            } else if (existing.contains(labelId)) {
                duplicates++;
            } else {
                try {
                    importOne(user, record, false);
                    imported++;
                } catch (RuntimeException e) {
                    log.warn("Failed to import COROS activity {}: {}", labelId, e.getMessage());
                    errors++;
                }
            }
        }
        user.setCorosLastSyncAt(LocalDateTime.now());
        userRepository.save(user);
        return new SyncResult(records.size(), imported, duplicates, errors);
    }

    /** Imports one record pushed by the COROS webhook. Skips records already imported. */
    public void importPushedActivity(User user, Map<String, Object> record) {
        String labelId = labelId(record);
        if (labelId == null || sessionRepository.existsByCorosActivityId(labelId)) return;
        try {
            importOne(user, record, true);
            log.info("Imported COROS activity {} for user {}", labelId, user.getId());
        } catch (DuplicateKeyException e) {
            log.debug("COROS activity {} imported concurrently", labelId);
        }
    }

    private void importOne(User user, Map<String, Object> record, boolean notifyUser) {
        CompletedSession saved = sessionService.saveSession(mapper.map(record), user.getId(), notifyUser);
        Object fitUrl = record.get("fitUrl");
        if (fitUrl == null) return;
        try {
            Optional<byte[]> fit = apiClient.downloadFit(String.valueOf(fitUrl));
            if (fit.isPresent()) {
                fitFileStore.store(saved, fit.get());
                fitFileService.recomputeMetricsAfterFitChange(saved);
            }
        } catch (RuntimeException e) {
            log.warn("Failed to store FIT for COROS activity {}: {}", saved.getCorosActivityId(), e.getMessage());
        }
    }

    static String labelId(Map<String, Object> record) {
        Object id = record.get("labelId");
        if (id == null) return null;
        String value = String.valueOf(id);
        return LABEL_ID.matcher(value).matches() ? value : null;
    }

    public record SyncResult(int totalFetched, int newlyImported, int skippedDuplicates, int skippedErrors) {}
}
