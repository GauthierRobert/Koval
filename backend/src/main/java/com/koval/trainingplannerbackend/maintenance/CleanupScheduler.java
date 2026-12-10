package com.koval.trainingplannerbackend.maintenance;

import com.koval.trainingplannerbackend.ai.ChatHistoryRepository;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.coach.ScheduledWorkout;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutRepository;
import com.koval.trainingplannerbackend.config.ScheduledJobLock;
import com.koval.trainingplannerbackend.config.audit.AuditLog;
import com.koval.trainingplannerbackend.notification.NotificationRepository;
import com.koval.trainingplannerbackend.training.TrainingRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;

/**
 * Daily maintenance jobs that prune stale documents to keep the working set small.
 * Cohabits with {@code ScheduledNotificationJob} and {@code RecurringSessionScheduler}.
 * Each job runs on one instance only ({@link ScheduledJobLock}).
 */
@Component
public class CleanupScheduler {

    private static final Logger log = LoggerFactory.getLogger(CleanupScheduler.class);
    private static final int ID_BATCH_SIZE = 500;
    /** Shorter than the daily schedule, longer than any run and the clock skew between instances. */
    private static final Duration LEASE = Duration.ofHours(1);

    private final ChatHistoryRepository chatHistoryRepository;
    private final ScheduledWorkoutRepository scheduledWorkoutRepository;
    private final TrainingRepository trainingRepository;
    private final UserRepository userRepository;
    private final NotificationRepository notificationRepository;
    private final ScheduledJobLock jobLock;

    @Value("${cleanup.chatHistory.retentionDays:90}")
    private int chatHistoryRetentionDays;

    @Value("${cleanup.fcmToken.retentionDays:60}")
    private int fcmTokenRetentionDays;

    @Value("${cleanup.notifications.readRetentionDays:30}")
    private int readNotificationRetentionDays;

    public CleanupScheduler(ChatHistoryRepository chatHistoryRepository,
                            ScheduledWorkoutRepository scheduledWorkoutRepository,
                            TrainingRepository trainingRepository,
                            UserRepository userRepository,
                            NotificationRepository notificationRepository,
                            ScheduledJobLock jobLock) {
        this.chatHistoryRepository = chatHistoryRepository;
        this.scheduledWorkoutRepository = scheduledWorkoutRepository;
        this.trainingRepository = trainingRepository;
        this.userRepository = userRepository;
        this.notificationRepository = notificationRepository;
        this.jobLock = jobLock;
    }

    @Scheduled(cron = "${cleanup.chatHistory.cron:0 0 3 * * *}")
    @AuditLog(action = "CLEANUP_CHAT_HISTORY")
    public void cleanOldChatHistories() {
        jobLock.runExclusively("cleanup:chat-history", LEASE, this::cleanOldChatHistoriesNow);
    }

    void cleanOldChatHistoriesNow() {
        LocalDateTime cutoff = LocalDateTime.now().minusDays(chatHistoryRetentionDays);
        long deleted = chatHistoryRepository.deleteByLastUpdatedAtBefore(cutoff);
        log.info("CleanupScheduler: deleted {} chat histories older than {}", deleted, cutoff);
    }

    @Scheduled(cron = "${cleanup.scheduledWorkouts.cron:0 15 3 * * *}")
    @AuditLog(action = "CLEANUP_ORPHANED_SCHEDULED_WORKOUTS")
    public void cleanOrphanedScheduledWorkouts() {
        jobLock.runExclusively("cleanup:orphaned-scheduled-workouts", LEASE, this::cleanOrphanedScheduledWorkoutsNow);
    }

    void cleanOrphanedScheduledWorkoutsNow() {
        // Walk all scheduled workouts (projected to id + trainingId) and drop those whose training
        // no longer exists. Existence is checked in batches instead of one query per workout.
        List<ScheduledWorkout> all = scheduledWorkoutRepository.findAllTrainingRefs();
        Set<String> existingTrainingIds = findExistingTrainingIds(all.stream()
                .map(ScheduledWorkout::getTrainingId)
                .filter(Objects::nonNull)
                .distinct()
                .toList());
        List<String> toDelete = all.stream()
                .filter(sw -> sw.getTrainingId() == null || !existingTrainingIds.contains(sw.getTrainingId()))
                .map(ScheduledWorkout::getId)
                .toList();
        if (!toDelete.isEmpty()) {
            scheduledWorkoutRepository.deleteAllById(toDelete);
        }
        log.info("CleanupScheduler: deleted {} orphaned scheduled workouts (scanned {})",
                toDelete.size(), all.size());
    }

    private Set<String> findExistingTrainingIds(List<String> trainingIds) {
        Set<String> existing = new HashSet<>();
        for (int from = 0; from < trainingIds.size(); from += ID_BATCH_SIZE) {
            List<String> batch = trainingIds.subList(from, Math.min(from + ID_BATCH_SIZE, trainingIds.size()));
            // Without blocks: a full training is 50-100 KB, and only the id is needed here.
            trainingRepository.findSummariesByIdIn(batch).forEach(t -> existing.add(t.getId()));
        }
        return existing;
    }

    @Scheduled(cron = "${cleanup.fcmToken.cron:0 30 3 * * *}")
    @AuditLog(action = "CLEANUP_FCM_TOKENS")
    public void cleanExpiredFcmTokens() {
        jobLock.runExclusively("cleanup:fcm-tokens", LEASE, this::cleanExpiredFcmTokensNow);
    }

    void cleanExpiredFcmTokensNow() {
        LocalDateTime cutoff = LocalDateTime.now().minusDays(fcmTokenRetentionDays);
        // Token lists only (for the count), then one targeted update instead of re-saving whole users.
        List<User> stale = userRepository.findFcmTokensOfStaleUsers(cutoff);
        int cleared = 0;
        for (User u : stale) {
            if (u.getFcmTokens() != null) {
                cleared += u.getFcmTokens().size();
            }
        }
        long users = stale.isEmpty() ? 0 : userRepository.clearFcmTokensOfStaleUsers(cutoff);
        log.info("CleanupScheduler: cleared {} FCM tokens from {} inactive users (cutoff {})",
                cleared, users, cutoff);
    }

    @Scheduled(cron = "${cleanup.notifications.cron:0 45 3 * * *}")
    @AuditLog(action = "CLEANUP_READ_NOTIFICATIONS")
    public void cleanOldReadNotifications() {
        jobLock.runExclusively("cleanup:read-notifications", LEASE, this::cleanOldReadNotificationsNow);
    }

    void cleanOldReadNotificationsNow() {
        Instant cutoff = Instant.now().minus(readNotificationRetentionDays, ChronoUnit.DAYS);
        long deleted = notificationRepository.deleteByReadTrueAndReadAtBefore(cutoff);
        log.info("CleanupScheduler: deleted {} read notifications older than {}", deleted, cutoff);
    }
}
