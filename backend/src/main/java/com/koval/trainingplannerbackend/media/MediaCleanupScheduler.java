package com.koval.trainingplannerbackend.media;

import com.koval.trainingplannerbackend.config.ScheduledJobLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;

/**
 * Daily cleanup of {@link Media} rows that were never confirmed by their uploader.
 * Removes both the GCS object (if present) and the Mongo document.
 */
@Component
public class MediaCleanupScheduler {

    private static final Logger log = LoggerFactory.getLogger(MediaCleanupScheduler.class);
    static final String JOB_NAME = "purge-unconfirmed-media";

    private final MediaRepository mediaRepository;
    private final MediaStorageService storage;
    private final ScheduledJobLock jobLock;

    public MediaCleanupScheduler(MediaRepository mediaRepository, MediaStorageService storage,
                                 ScheduledJobLock jobLock) {
        this.mediaRepository = mediaRepository;
        this.storage = storage;
        this.jobLock = jobLock;
    }

    @Scheduled(cron = "0 30 3 * * *")
    public void purgeUnconfirmedMedia() {
        if (!storage.isEnabled()) {
            return;
        }
        // Every instance fires the cron: only one runs the (idempotent) purge.
        jobLock.runExclusively(JOB_NAME, Duration.ofHours(1), this::purge);
    }

    private void purge() {
        LocalDateTime cutoff = LocalDateTime.now().minus(storage.getProperties().getUnconfirmedRetention());
        List<Media> stale = mediaRepository.findByConfirmedFalseAndCreatedAtBefore(cutoff);
        if (stale.isEmpty()) {
            return;
        }
        log.info("Purging {} unconfirmed media older than {}", stale.size(), cutoff);
        try {
            // Batched deletes; objects the batch did not remove are retried one by one.
            storage.deleteObjects(stale.stream().map(Media::getObjectName).toList());
        } catch (Exception batchFailure) {
            for (Media media : stale) {
                try {
                    storage.deleteObject(media.getObjectName());
                } catch (Exception e) {
                    log.warn("Failed to delete stale GCS object {}: {}", media.getObjectName(), e.getMessage());
                }
            }
        }
        // One delete with $in instead of one round trip per document.
        mediaRepository.deleteAllById(stale.stream().map(Media::getId).toList());
    }
}
