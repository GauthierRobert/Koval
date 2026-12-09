package com.koval.trainingplannerbackend.integration.sync;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.ScheduledJobLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

/**
 * Retries outbound workout syncs that failed (provider down, token being refreshed, rate limit...).
 * Every {@code workout-sync.retry.interval} (default 5 min) one instance picks the FAILED and
 * DELETE_FAILED records whose {@code nextRetryAt} is due and runs them again through
 * {@link WorkoutSyncExecutor}, which schedules the next attempt or gives up.
 *
 * <p>A record stops being retried when the athlete disconnected the provider, when its workout
 * date has passed, or when the workout no longer exists (its remote copy is then removed).
 */
@Component
public class WorkoutSyncRetryJob {

    private static final Logger log = LoggerFactory.getLogger(WorkoutSyncRetryJob.class);
    private static final int BATCH_SIZE = 100;

    private final WorkoutSyncRecordRepository recordRepository;
    private final WorkoutSyncDispatcher dispatcher;
    private final WorkoutSyncPayloadResolver resolver;
    private final WorkoutSyncExecutor executor;
    private final UserRepository userRepository;
    private final ScheduledJobLock jobLock;

    public WorkoutSyncRetryJob(WorkoutSyncRecordRepository recordRepository,
                               WorkoutSyncDispatcher dispatcher,
                               WorkoutSyncPayloadResolver resolver,
                               WorkoutSyncExecutor executor,
                               UserRepository userRepository,
                               ScheduledJobLock jobLock) {
        this.recordRepository = recordRepository;
        this.dispatcher = dispatcher;
        this.resolver = resolver;
        this.executor = executor;
        this.userRepository = userRepository;
        this.jobLock = jobLock;
    }

    @Scheduled(fixedDelayString = "${workout-sync.retry.interval:PT5M}",
            initialDelayString = "${workout-sync.retry.initial-delay:PT2M}")
    public void retryDue() {
        jobLock.runExclusively("workout-sync-retry", Duration.ofMinutes(4), this::runOnce);
    }

    int runOnce() {
        LocalDateTime now = LocalDateTime.now();
        int retried = 0;
        for (WorkoutSyncStatus status : List.of(WorkoutSyncStatus.FAILED, WorkoutSyncStatus.DELETE_FAILED)) {
            for (WorkoutSyncRecord record : recordRepository
                    .findByStatusAndNextRetryAtLessThanEqualOrderByNextRetryAtAsc(status, now, PageRequest.of(0, BATCH_SIZE))) {
                try {
                    retry(record);
                    retried++;
                } catch (RuntimeException e) {
                    log.warn("Retry of sync record {} failed: {}", record.getId(), e.getMessage());
                }
            }
        }
        if (retried > 0) log.info("Retried {} failed workout syncs", retried);
        return retried;
    }

    private void retry(WorkoutSyncRecord record) {
        WorkoutSyncProvider provider = dispatcher.providerById(record.getProviderId()).orElse(null);
        User athlete = userRepository.findById(record.getAthleteId()).orElse(null);
        if (provider == null || athlete == null) {
            executor.giveUp(record, "Provider or athlete no longer exists");
            return;
        }
        if (record.getStatus() == WorkoutSyncStatus.DELETE_FAILED) {
            executor.delete(provider, athlete, record);
            return;
        }
        // Connected is enough: the record exists, so the workout was pushed (automatically or by hand).
        if (!provider.isConnected(athlete)) {
            executor.giveUp(record, "The account is disconnected");
            return;
        }
        Optional<WorkoutSyncPayload> payload = resolver.resolve(record.getAthleteId(),
                record.getSourceType(), record.getSourceId());
        if (payload.isEmpty()) {
            // The workout was removed or unshared meanwhile: drop whatever reached the provider.
            executor.delete(provider, athlete, record);
            return;
        }
        if (payload.get().scheduledDate() != null && payload.get().scheduledDate().isBefore(LocalDate.now())) {
            executor.giveUp(record, null);
            return;
        }
        executor.upsert(provider, athlete, payload.get());
    }
}
