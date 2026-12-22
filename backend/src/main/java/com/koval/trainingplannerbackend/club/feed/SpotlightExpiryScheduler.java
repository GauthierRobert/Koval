package com.koval.trainingplannerbackend.club.feed;

import com.koval.trainingplannerbackend.config.ScheduledJobLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.LocalDateTime;

/**
 * Hourly job that unpins MEMBER_SPOTLIGHT events whose {@code spotlightExpiresAt} is
 * in the past. Idempotent, and run by one instance at a time: each unpin broadcasts a feed
 * update, which every instance would otherwise send again.
 */
@Component
public class SpotlightExpiryScheduler {

    private static final Logger log = LoggerFactory.getLogger(SpotlightExpiryScheduler.class);
    private static final String JOB_NAME = "spotlight-expiry";

    private final ClubFeedSpotlightService spotlightService;
    private final ScheduledJobLock jobLock;

    public SpotlightExpiryScheduler(ClubFeedSpotlightService spotlightService, ScheduledJobLock jobLock) {
        this.spotlightService = spotlightService;
        this.jobLock = jobLock;
    }

    @Scheduled(cron = "0 0 * * * *")
    public void unpinExpiredSpotlights() {
        jobLock.runExclusively(JOB_NAME, Duration.ofMinutes(10), () -> {
            int unpinned = spotlightService.unpinExpiredSpotlights(LocalDateTime.now());
            if (unpinned > 0) {
                log.info("Unpinned {} expired spotlight(s)", unpinned);
            }
        });
    }
}
